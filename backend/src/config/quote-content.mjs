export function itemContent(item) {
  const plan = item.packageDetails || {};
  const features = plan.features || [];
  const description = (item.description || '').trim();
  const defaultText = features.join(', ') === description || features.join('\n') === description;
  const lines = description.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  return {
    features: features.length ? features : lines,
    custom: features.length && !defaultText ? description : '',
    details: [
      ['Delivery time', item.packageDelivery],
      ['Minimum duration', item.packageMinimumDuration],
      ['Included support', item.packageSupport],
      ['Project timeline', plan.completionTime !== item.packageDelivery && plan.completionTime],
      ['Suitable for', plan.suitableFor],
      ['Reporting', plan.reporting],
      ['Package note', item.packageNote],
    ].filter(([, value]) => value),
  };
}
