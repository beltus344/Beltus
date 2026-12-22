import { builtInCategoryOptions } from '../config/package-categories.mjs';
import { Package } from '../models/package.model.js';

const categoryNames = new Map(builtInCategoryOptions);
const snapshotFields = ['packageName', 'packageNote', 'packageDelivery', 'packageSupport', 'packageMinimumDuration', 'packageDetails'];

function fromPackage(plan) {
  return {
    packageName: plan.name,
    packageNote: plan.note || '',
    packageDelivery: plan.delivery || plan.completionTime || '',
    packageSupport: plan.support || '',
    packageMinimumDuration: plan.minimumDuration || '',
    packageDetails: {
      category: categoryNames.get(plan.category) || plan.category,
      priceType: plan.priceType, price: plan.price, taxRate: plan.taxRate,
      completionTime: plan.completionTime, suitableFor: plan.suitableFor, reporting: plan.reporting,
      badge: plan.badge, features: plan.features, benefits: plan.benefits,
      termsAndConditions: plan.termsAndConditions ?? plan.terms ?? '',
    },
  };
}

export async function snapshotPackages(items, previous = [], { legacy = false, session = null } = {}) {
  const saved = new Map(previous.map((item) => [String(item._id), item]));
  const rows = items.map((row) => {
    const { _id, ...item } = row.toObject ? row.toObject() : row;
    const prior = saved.get(String(_id));
    if (prior?.packageDetails && String(prior.packageId) === String(item.packageId)) {
      for (const field of snapshotFields) item[field] = prior[field];
    }
    return item;
  });
  const ids = [...new Set(rows.filter((item) => item.packageId && !item.packageDetails).map((item) => String(item.packageId)))];
  if (!ids.length) return rows;
  const plans = await Package.find({ _id: { $in: ids } }).session(session).lean();
  const byId = new Map(plans.map((plan) => [String(plan._id), fromPackage(plan)]));
  return rows.map((item) => {
    const snapshot = !item.packageDetails && byId.get(String(item.packageId));
    if (!snapshot) return item;
    if (!legacy) return { ...item, ...snapshot };
    // Older documents have their own description. Never add newly advertised features to them.
    const { features = [], ...metadata } = snapshot.packageDetails;
    const matches = [features.join(', '), features.join('\n')].includes(item.description);
    return {
      ...snapshot, ...item,
      packageDetails: matches ? snapshot.packageDetails : { category: metadata.category, priceType: metadata.priceType },
    };
  });
}
