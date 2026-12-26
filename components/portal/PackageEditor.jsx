import { RefreshForm, useRefreshState } from './PortalRefresh';
import { Check, Headphones, ListChecks, LoaderCircle, Package, Plus } from 'lucide-react';
import { defaultTermsByCategory, optionKey } from '@/backend/src/config/package-categories.mjs';
import { MAX_FEATURE_LENGTH, MAX_PACKAGE_FEATURES } from '@/backend/src/config/quote-limits.mjs';
import { packageLines } from '@/lib/package-catalog.mjs';
import styles from './PackageCatalog.module.css';

const choices = {
  priceType: ['One-time', 'Monthly', 'Quarterly', 'Annual', 'Custom project'],
  delivery: ['1-3 Days', '3-5 Days', '7-10 Days', '15-20 Days', '20-30 Days', '30-45 Days'],
  minimumDuration: ['1 Month', '3 Months', '6 Months', '12 Months'],
  completionTime: ['1-2 Weeks', '2-4 Weeks', '30-45 Days', '45-60 Days', '60-90 Days', '60-120 Days'],
  support: ['30 Days Free Support', '3 Months', '3 Months Free Support', '6 Months', '6 Months Free Support', '1 Year'],
};

// Stored values are trimmed, so even a saved option called "Other" stays selectable.
const customChoice = ' ';

function Choice({ label, name, initial, packages }) {
  const [custom, setCustom] = useRefreshState('package.custom.' + name, false);
  const required = name === 'priceType';
  const options = new Set([...choices[name], ...packages.map((plan) => plan[name]).filter(Boolean)]);
  if (initial) options.add(initial);
  return <div className={styles.choice}>
    <label>{label}
      <select name={custom ? undefined : name} defaultValue={custom ? customChoice : initial || ''} required={required}
        onChange={(event) => setCustom(event.target.value === customChoice)}>
        {!required && <option value="">Not specified</option>}
        {[...options].map((value) => <option key={value} value={value}>{value}</option>)}
        <option value={customChoice}>Other…</option>
      </select>
    </label>
    {custom && <label>Custom {label.toLowerCase()}
      <input name={name} required={required} pattern={required ? '.*\\S.*' : undefined}
        maxLength={required ? 50 : name === 'support' ? 100 : 80} />
    </label>}
  </div>;
}

function LineField({ name, label, initial = [], limit, required }) {
  const [value, setValue] = useRefreshState('package.lines.' + name, initial.join('\n'));
  const lines = packageLines(value);
  const long = lines.findIndex((line) => line.length > MAX_FEATURE_LENGTH);
  const error = lines.length > limit ? 'Enter up to ' + limit + ' items.'
    : long !== -1 ? 'Shorten item ' + (long + 1) + ' to ' + MAX_FEATURE_LENGTH + ' characters.'
      : required && value && !lines.length ? 'Enter at least one feature.' : '';
  return <label>
    <span className={styles.lineLabel}>{label} <small>{lines.length} / {limit}</small></span>
    <textarea name={name} rows={4} value={value} required={required}
      ref={(node) => { if (node) node.setCustomValidity(error); }}
      onChange={(event) => setValue(event.target.value)}
      placeholder={required ? 'Responsive design\nContact form\nSEO setup' : 'Enter one benefit per line'} />
    {error ? <small role="alert">{error}</small> : <small>One item per line, up to {MAX_FEATURE_LENGTH} characters each.</small>}
  </label>;
}

const defaultTerms = (category) => Object.hasOwn(defaultTermsByCategory, category) ? defaultTermsByCategory[category] : '';

export default function PackageEditor({ plan, category, categories, packages, onSave, onCancel, saving }) {
  const original = categories.find((group) => group.key === (plan ? optionKey(plan.category) : category))?.value || 'websites';
  const [selected, setSelected] = useRefreshState('package.selected', original);
  const [terms, setTerms] = useRefreshState('package.terms', plan?.termsAndConditions ?? plan?.terms ?? defaultTerms(original));
  function selectCategory(event) {
    const next = event.target.value;
    if (!plan && terms === defaultTerms(selected)) setTerms(defaultTerms(next));
    setSelected(next);
  }

  function submit(event) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    const categoryName = (selected || data.customCategory).normalize('NFC').trim().replace(/\s+/g, ' ');
    const matching = categories.find(({ key, title }) => key === optionKey(categoryName) || optionKey(title) === optionKey(categoryName));
    data.category = selected || matching?.value || categoryName;
    delete data.customCategory;
    for (const key of Object.keys(choices)) {
      const value = data[key].normalize('NFC').trim().replace(/\s+/g, ' ');
      const saved = [...choices[key], ...packages.map((p) => p[key])].find((v) => v && optionKey(v) === optionKey(value));
      data[key] = saved || value;
    }
    data.features = packageLines(data.features);
    data.benefits = packageLines(data.benefits);
    void onSave(data);
  }
  const choice = (name, label) => <Choice name={name} label={label} initial={plan?.[name] || (name === 'priceType' ? 'One-time' : '')} packages={packages} />;

  return <>
    <header className={styles.editHeading}>
      <h2 id="package-dialog-title">{plan ? 'Edit ' + plan.name : 'Add a package'}</h2>
      <p>Saved packages appear in the team catalogue and on the public pricing page.</p>
    </header>
    <RefreshForm draftKey="package" className={styles.editor} onSubmit={submit}>
      <div className={styles.formBody}>
        <fieldset>
          <legend><Package size={18} aria-hidden="true" /> Package &amp; pricing</legend>
          <div className={styles.fields}>
            <label>Package name<input name="name" required minLength={2} pattern=".*\S.*" maxLength={120}
              defaultValue={plan?.name} placeholder="Business Growth Package" /></label>
            <div className={styles.choice}>
              <label>Category<select name="category" value={selected} onChange={selectCategory}>
                {categories.map(({ value, title }) => <option value={value} key={value}>{title}</option>)}
                <option value="">Other (add a category)</option>
              </select></label>
              {!selected && <label>New category name<input name="customCategory" required pattern=".*\S.*" maxLength={80} placeholder="Cloud services" /></label>}
            </div>
            <label>Price<input name="price" required pattern=".*\S.*" maxLength={100} defaultValue={plan?.price} placeholder="₹29,999 or ₹9,999/month" /></label>
            {choice('priceType', 'Price type')}
            <label>Tax rate (%)<input name="taxRate" type="number" min="0" max="100" step="0.01" required defaultValue={plan?.taxRate ?? 18} /></label>
            <label>Badge<input name="badge" maxLength={60} defaultValue={plan?.badge} placeholder="Popular (optional)" /></label>
          </div>
        </fieldset>
        <fieldset>
          <legend><Headphones size={18} aria-hidden="true" /> Delivery &amp; support <small>Optional</small></legend>
          <div className={styles.fields}>
            {choice('delivery', 'Delivery time')}
            {choice('minimumDuration', 'Minimum duration')}
            {choice('completionTime', 'Project timeline')}
            {choice('support', 'Included support')}
            <label>Suitable for<input name="suitableFor" maxLength={300} defaultValue={plan?.suitableFor} placeholder="Ideal customers" /></label>
            <label>Reporting<input name="reporting" maxLength={200} defaultValue={plan?.reporting} placeholder="Monthly report" /></label>
          </div>
        </fieldset>
        <fieldset className={styles.contentFields}>
          <legend><ListChecks size={18} aria-hidden="true" /> Features &amp; terms</legend>
          <div className={styles.fields}>
            <LineField name="features" label="Included features" initial={plan?.features} limit={MAX_PACKAGE_FEATURES} required />
            <LineField name="benefits" label="Benefits (optional)" initial={plan?.benefits} limit={20} />
            <label>Package note<textarea name="note" rows={3} maxLength={500} defaultValue={plan?.note} placeholder="Important notes or exclusions" /></label>
            <label>Terms &amp; conditions<textarea name="termsAndConditions" rows={3} maxLength={5000} value={terms} onChange={(event) => setTerms(event.target.value)} /></label>
          </div>
        </fieldset>
      </div>
      <footer className={styles.dialogActions}>
        <button type="button" disabled={saving} onClick={onCancel}>Cancel</button>
        <button className={styles.primary} disabled={saving} type="submit">
          {saving ? <LoaderCircle className="animate-spin" size={16} /> : plan ? <Check size={16} /> : <Plus size={16} />}
          {saving ? 'Saving…' : plan ? 'Save changes' : 'Save package'}
        </button>
      </footer>
    </RefreshForm>
  </>;
}
