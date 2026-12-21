import { Router } from 'express';
import { z } from 'zod';
import { MAX_FEATURE_LENGTH, MAX_PACKAGE_FEATURES } from '../config/quote-limits.mjs';
import { authenticate, requirePermission } from '../middleware/authenticate.js';
import { Package } from '../models/package.model.js';
import { Role } from '../models/role.model.js';
import { PackageCatalogState } from '../models/package-catalog-state.model.js';
import { generatePackageCatalogPdf } from '../services/package-catalog-pdf.service.js';
import { HttpError } from '../utils/http-error.js';
import {
  amcPlans, customSoftwarePackages, ecommercePackages, leadPackages, marketingPackages,
  schoolPackages, seoPackages, websitePackages,
} from '../data/pricing.js';

const router = Router();
const categorySchema = z.string()
  .transform((value) => value.normalize('NFC').trim().replace(/\s+/g, ' '))
  .pipe(z.string().min(1, 'Enter a category name.').max(80).regex(/^[^\p{Cc}]+$/u, 'Enter a valid category name.'));
const packageSchema = z.object({
  category: categorySchema,
  name: z.string().trim().min(2).max(120),
  price: z.string().trim().min(1).max(100),
  priceType: z.string().trim().min(1).max(50),
  termsAndConditions: z.string().trim().max(5000).default(''),
  taxRate: z.coerce.number().min(0).max(100).default(18),
  delivery: z.string().trim().max(80).default(''),
  minimumDuration: z.string().trim().max(80).default(''),
  completionTime: z.string().trim().max(80).default(''),
  support: z.string().trim().max(100).default(''),
  suitableFor: z.string().trim().max(300).default(''),
  note: z.string().trim().max(500).default(''),
  reporting: z.string().trim().max(200).default(''),
  badge: z.string().trim().max(60).default(''),
  features: z.array(z.string().trim().min(1).max(MAX_FEATURE_LENGTH)).min(1).max(MAX_PACKAGE_FEATURES),
  benefits: z.array(z.string().trim().min(1).max(160)).max(20).default([]),
});
const adminOnly = [authenticate, requirePermission('system.manage')];
const catalogKey = 'beltus-pricing-catalog-v1';
const defaultTermsByCategory = {
  websites: '50% Advance + 50% Before Delivery',
  ecommerce: '50% Advance + 50% Before Delivery',
  seo: 'Monthly Advance Payment',
  marketing: 'Monthly Advance Payment',
  leads: 'Monthly Advance Payment',
  school: '40% Advance + 40% Midway + 20% Final',
  software: '40% Advance + 40% Midway + 20% Final',
  amc: 'Annual Advance Payment',
};
const packageDefaults = (input) => {
  const { terms: legacyTerms, ...packageData } = input;
  return {
    ...packageData,
    taxRate: input.taxRate ?? 18,
    termsAndConditions: input.termsAndConditions ?? legacyTerms ?? (Object.hasOwn(defaultTermsByCategory, input.category) ? defaultTermsByCategory[input.category] : ''),
  };
};

const initialCatalog = [
  ['websites', websitePackages], ['ecommerce', ecommercePackages], ['seo', seoPackages],
  ['marketing', marketingPackages], ['leads', leadPackages], ['school', schoolPackages],
  ['software', customSoftwarePackages], ['amc', amcPlans],
].flatMap(([category, plans]) => plans.map((plan) => ({ category, ...plan, termsAndConditions: defaultTermsByCategory[category] || '', taxRate: 18, isCustom: false })));

async function ensureInitialCatalog() {
  const isSeeded = await PackageCatalogState.exists({ key: catalogKey });
  if (!isSeeded) await Package.bulkWrite(initialCatalog.map((item) => ({
    updateOne: {
      filter: { category: item.category, name: item.name },
      update: { $setOnInsert: item },
      upsert: true,
    },
  })), { ordered: false });
  if (!isSeeded) {
    try { await PackageCatalogState.create({ key: catalogKey, seededAt: new Date() }); }
    catch (error) { if (error?.code !== 11000) throw error; }
  }
  const defaultsMigrationKey = 'beltus-package-terms-tax-v1';
  if (!(await PackageCatalogState.exists({ key: defaultsMigrationKey }))) {
    await Package.updateMany({ taxRate: { $exists: false } }, { $set: { taxRate: 18 } });
    await Package.collection.updateMany(
      { termsAndConditions: { $exists: false }, terms: { $type: 'string' } },
      [{ $set: { termsAndConditions: '$terms' } }],
    );
    await Promise.all(Object.entries(defaultTermsByCategory).map(([category, termsAndConditions]) =>
      Package.updateMany({ category, termsAndConditions: { $exists: false } }, { $set: { termsAndConditions } })
    ));
    try { await PackageCatalogState.create({ key: defaultsMigrationKey, seededAt: new Date() }); }
    catch (error) { if (error?.code !== 11000) throw error; }
  }
}

router.get('/public', async (_request, response) => {
  const packages = await Package.find({})
    .select('category name price priceType delivery minimumDuration completionTime support suitableFor note reporting badge features benefits')
    .sort({ category: 1, createdAt: 1, name: 1, _id: 1 })
    .lean();

  response.set('Cache-Control', 'no-store');
  response.json({ ok: true, data: { packages } });
});

async function loadCatalog() {
  await ensureInitialCatalog();
  const packages = await Package.find({}).sort({ category: 1, createdAt: 1, name: 1, _id: 1 }).lean();
  return packages.map(packageDefaults);
}

router.get('/', authenticate, async (_request, response) => {
  response.json({ ok: true, data: { packages: await loadCatalog() } });
});

router.get('/export.pdf', authenticate, requirePackageStaff, async (_request, response) => {
  const packages = await loadCatalog();
  if (!packages.length) throw new HttpError(404, 'EMPTY_CATALOG', 'There are no packages to export.');
  const pdf = await generatePackageCatalogPdf(packages);
  response.set('Cache-Control', 'private, no-store').attachment('Beltus-Packages.pdf').send(pdf);
});

async function requirePackageStaff(request, _response, next) {
  const role = await Role.exists({
    _id: { $in: request.user.roleIds },
    $or: [{ name: 'Employee' }, { permissions: 'system.manage' }],
  });
  if (!role) throw new HttpError(403, 'FORBIDDEN', 'You do not have permission to add or export packages.');
  next();
}

router.post('/', authenticate, requirePackageStaff, async (request, response, next) => {
  try {
    const input = packageSchema.parse(request.body);
    const packageRecord = await Package.create({ ...packageDefaults(input), isCustom: true });
    response.status(201).json({ ok: true, data: { package: packageRecord } });
  } catch (error) {
    if (error?.code === 11000) return next(new HttpError(409, 'PACKAGE_EXISTS', 'A package with this name already exists in that category.'));
    next(error);
  }
});

router.patch('/:id', ...adminOnly, async (request, response, next) => {
  try {
    if (!/^[a-f\d]{24}$/i.test(request.params.id)) throw new HttpError(400, 'INVALID_PACKAGE_ID', 'The package ID is invalid.');
    const input = packageSchema.parse(request.body);
    const packageRecord = await Package.findByIdAndUpdate(request.params.id, packageDefaults(input), { new: true, runValidators: true });
    if (!packageRecord) throw new HttpError(404, 'PACKAGE_NOT_FOUND', 'Package was not found.');
    response.json({ ok: true, data: { package: packageRecord } });
  } catch (error) {
    if (error?.code === 11000) return next(new HttpError(409, 'PACKAGE_EXISTS', 'A package with this name already exists in that category.'));
    next(error);
  }
});

router.delete('/:id', ...adminOnly, async (request, response) => {
  if (!/^[a-f\d]{24}$/i.test(request.params.id)) throw new HttpError(400, 'INVALID_PACKAGE_ID', 'The package ID is invalid.');
  const deleted = await Package.findByIdAndDelete(request.params.id);
  if (!deleted) throw new HttpError(404, 'PACKAGE_NOT_FOUND', 'Package was not found.');
  response.json({ ok: true, data: { deleted: true, id: request.params.id } });
});

export default router;
