import { cleanTitle, designationKey, employeeDesignations, pageLevels } from '../config/page-access.mjs';
import { EmployeeDesignation, EmployeeDetails } from '../models/employee-details.model.js';
import { PageAccess } from '../models/page-access.model.js';
import { Role } from '../models/role.model.js';
import { User } from '../models/user.model.js';

export function employeeOnly(roles) {
  return roles.some(({ name }) => name === 'Employee')
    && !roles.some(({ name }) => ['Super Admin', 'Admin', 'Client'].includes(name));
}

function validPages(pages) {
  return Object.fromEntries(Object.entries(pages ?? {}).filter(([page, level]) =>
    Object.hasOwn(pageLevels, page) && pageLevels[page].includes(level)));
}

export async function designationPages(title) {
  const key = designationKey(title);
  if (!key) return {};
  const record = await PageAccess.findById(key).select('pages').lean();
  return validPages(record?.pages);
}

// Read the current employment record and grants on each protected request.
// Never trust a browser setting, a sign-in token's designation or the profile display name.
export async function employeeAccess(user, roles) {
  const assigned = roles ?? await Role.find({ _id: { $in: user.roleIds } }).select('name').lean();
  if (!employeeOnly(assigned)) return { pages: {} };
  const record = await EmployeeDetails.findOne({ userId: user.id }).select('details.designation').lean();
  const designation = cleanTitle(record ? record.details?.designation : user.designation);
  return { designation, pages: await designationPages(designation) };
}

export function permits(pages, page, method) {
  return pages[page] === 'manage' || (pages[page] === 'view' && ['GET', 'HEAD'].includes(method));
}

export async function designationDirectory() {
  const [role, saved, policies] = await Promise.all([
    Role.findOne({ name: 'Employee' }).select('_id').lean(),
    EmployeeDesignation.distinct('name'),
    PageAccess.find().select('designation pages revision').lean(),
  ]);
  const users = role ? await User.find({ roles: role._id, deletedAt: null })
    .select('isActive employeeProfile.designation').lean() : [];
  const profiles = await EmployeeDetails.find({ userId: { $in: users.map((item) => item._id) } })
    .select('userId details.designation').lean();
  const titles = new Map(profiles.map((item) => [String(item.userId), item.details?.designation]));
  const directory = new Map();
  function add(value) {
    const name = cleanTitle(value);
    const key = designationKey(name);
    if (!name || name.length > 100) return;
    if (!directory.has(key)) directory.set(key, { name, count: 0, active: 0, pages: {}, revision: 0 });
    return directory.get(key);
  }
  [...employeeDesignations, ...saved].forEach(add);
  for (const user of users) {
    const id = String(user._id);
    const entry = add(titles.has(id) ? titles.get(id) : user.employeeProfile?.designation);
    if (entry) {
      entry.count++;
      if (user.isActive) entry.active++;
    }
  }
  for (const policy of policies) {
    const entry = add(policy.designation);
    if (entry) Object.assign(entry, { pages: validPages(policy.pages), revision: policy.revision });
  }
  return [...directory.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'en'));
}
