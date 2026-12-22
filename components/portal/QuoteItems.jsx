import { Check } from 'lucide-react';
import { itemContent } from '@/backend/src/config/quote-content.mjs';
import styles from './QuoteItems.module.css';

const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });

function Checklist({ entries }) {
  return <ul>{entries.map((entry, i) =>
    <li key={i}><Check size={14} aria-hidden="true" />{entry}</li>)}</ul>;
}

export default function QuoteItems({ items }) {
  return <div className={styles.items}>
    {items.map((item, index) => {
      const { features, custom, details } = itemContent(item);
      const benefits = item.packageDetails?.benefits || [];
      return <section key={item._id || index} className={styles.item}>
        <div className={styles.line}>
          <div>
            <strong>{item.title || item.packageName}</strong>
            <span>{item.quantity} × {currency.format(item.rate)}
              {item.adjustmentPercent ? ` · Adjustment ${item.adjustmentPercent}%` : ''}
            </span>
          </div>
          <strong>{currency.format(item.amount)}</strong>
        </div>
        {Boolean(features.length || details.length || benefits.length || custom) && <details>
          <summary>{features.length ? `${features.length} included ${features.length === 1 ? 'feature' : 'features'}` : 'Service details'}</summary>
          {features.length > 0 && <Checklist entries={features} />}
          {custom && <p>{custom}</p>}
          {details.map(([key, value]) => <p key={key}><b>{key}</b> · {value}</p>)}
          {benefits.length > 0 && <><b>Benefits</b><Checklist entries={benefits} /></>}
        </details>}
      </section>;
    })}
  </div>;
}
