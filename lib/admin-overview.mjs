export const openStages = ['Pending Review', 'Assigned', 'In Progress', 'Submitted', 'Revision Requested'];

const localDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
});

export function dayKey(date) {
  return localDate.format(date);
}

export function projectSummary(projects) {
  const stages = openStages.map((name) => ({ name, count: 0, value: 0 }));
  const open = [];
  let value = 0;
  let completed = 0;
  for (const project of projects) {
    if (project.status === 'Completed') completed++;
    const stage = stages.find(({ name }) => name === project.status);
    if (!stage) continue;
    const amount = Number(project.estimatedValue) || 0;
    stage.count++;
    stage.value += amount;
    value += amount;
    open.push(project);
  }
  open.sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate));
  return { stages, open, value, completed };
}

export function taskSummary(tasks, today) {
  const tomorrow = new Date(today + 'T00:00:00Z');
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  const nextDay = dayKey(tomorrow);
  // Older workspace tasks may have a text label in place of an ISO date.
  const due = (date) => {
    if (date === 'Today') return today;
    if (date === 'Tomorrow') return nextDay;
    return /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : '';
  };
  const items = tasks.map((task) => ({ ...task, due: due(task.date) }));
  const pending = items.filter((item) => !item.done);
  items.sort((a, b) => Number(a.done) - Number(b.done)
    || (a.due || 'z').localeCompare(b.due || 'z')
    || Number(b.priority === 'High') - Number(a.priority === 'High'));
  return {
    items, nextDay,
    remaining: pending.length,
    completed: items.length - pending.length,
    dueToday: pending.filter((task) => task.due === today).length,
    overdue: pending.filter((task) => task.due && task.due < today).length,
  };
}
