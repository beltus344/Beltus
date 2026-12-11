import { EmployeeDetails } from '../models/employee-details.model.js';
import { Role } from '../models/role.model.js';
import { User } from '../models/user.model.js';
import { HttpError } from '../utils/http-error.js';

const indiaDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' });
const noBirthdays = { personal: null, colleagues: [] };

export async function readEmployeeBirthdays({ id, roleIds }, now = new Date()) {
  const roles = await Role.find({ $or: [{ _id: { $in: roleIds } }, { name: 'Employee' }] }).select('name').lean();
  const viewerRoles = roles.filter((role) => roleIds.includes(String(role._id))).map((role) => role.name);
  if (!viewerRoles.includes('Super Admin') && (!viewerRoles.includes('Employee') || viewerRoles.includes('Client'))) {
    throw new HttpError(403, 'BIRTHDAYS_FORBIDDEN', 'Birthday notices are available in staff workspaces.');
  }

  const today = indiaDate.format(now);
  const startOfToday = new Date(`${today}T00:00:00+05:30`);
  const nextMidnight = startOfToday.getTime() + 86_400_000;
  const refreshAfterMs = nextMidnight - now.getTime();
  const employeeRole = roles.find(({ name }) => name === 'Employee');
  if (!employeeRole) return { ...noBirthdays, refreshAfterMs };

  const birthdays = await User.aggregate([
    { $match: { roles: employeeRole._id, isActive: true, deletedAt: null } },
    {
      $lookup: {
        from: EmployeeDetails.collection.name,
        localField: '_id',
        foreignField: 'userId',
        pipeline: [{ $project: { _id: 0, dob: '$details.dob' } }],
        as: 'profile',
      },
    },
    {
      $project: {
        firstName: 1,
        lastName: 1,
        birthday: {
          $convert: {
            input: { $ifNull: [{ $arrayElemAt: ['$profile.dob', 0] }, '$employeeProfile.dob'] },
            to: 'date',
            onError: null,
            onNull: null,
          },
        },
      },
    },
    { $match: { birthday: { $lt: new Date(`${today}T23:59:59.999Z`), $ne: null } } },
    { $match: { $expr: { $eq: [{ $dateToString: { date: '$birthday', format: '%m-%d', timezone: 'UTC' } }, today.slice(5)] } } },
    { $sort: { firstName: 1, lastName: 1, _id: 1 } },
    { $project: { firstName: 1, lastName: 1 } },
  ]);

  return {
    personal: birthdays.find((employee) => String(employee._id) === id)?.firstName || null,
    colleagues: birthdays.filter((employee) => String(employee._id) !== id)
      .map(({ firstName, lastName }) => `${firstName} ${lastName}`.trim()),
    refreshAfterMs,
  };
}
