import { type Card } from './cards';
import { Icon, type IconName } from './icons';

const money = (value: number, currency = 'INR') =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency, maximumFractionDigits: 0 }).format(
    value
  );

const longDate = (iso: string) => {
  const date = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(date.getTime())
    ? iso
    : date.toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
      });
};

function Frame({
  icon,
  title,
  tone,
  children,
}: {
  icon: IconName;
  title: string;
  tone?: 'alarm' | 'soft';
  children: React.ReactNode;
}) {
  return (
    <article className={`card ${tone ? `card-${tone}` : ''}`}>
      <h3 className="card-head">
        <Icon name={icon} />
        {title}
      </h3>
      <div className="card-body">{children}</div>
    </article>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="kv">
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

function CardView({ card }: { card: Card }) {
  switch (card.kind) {
    case 'account':
      return (
        <Frame icon="user" title="Account">
          <p className="card-big">{card.name}</p>
          <dl>
            <Row label="Account" value={card.account} />
            <Row label="Plan" value={card.plan} />
            <Row label="Renews" value={longDate(card.renewal_date)} />
            <Row label="This month" value={money(card.bill_this_month, card.currency)} />
            <Row label="Last month" value={money(card.bill_last_month, card.currency)} />
          </dl>
        </Frame>
      );
    case 'notice':
      return (
        <Frame icon="alert" title={card.title} tone="alarm">
          <p>{card.text}</p>
        </Frame>
      );
    case 'plan_change':
      if (card.step === 'confirm') {
        return (
          <Frame icon="swap" title="Plan change: waiting for your yes">
            <p className="card-big">
              {card.from_plan} to {card.to_plan}
            </p>
            <p>
              {card.price != null ? `${money(card.price, card.currency)} a month. ` : ''}
              Nothing is recorded until you say yes.
            </p>
          </Frame>
        );
      }
      if (card.step === 'requested') {
        return (
          <Frame icon="check" title="Plan change requested" tone="soft">
            <p className="card-big">{card.to_plan}</p>
            <p>A manager must approve this. Your plan has not changed yet.</p>
            {card.request_id != null && (
              <p className="card-meta">Request {String(card.request_id)}</p>
            )}
          </Frame>
        );
      }
      return (
        <Frame icon="swap" title="Plan change cancelled">
          <p>Nothing was changed.</p>
        </Frame>
      );
    case 'outage': {
      const label = { normal: 'No known issues', degraded: 'Slow service', outage: 'Outage' }[
        card.area_status
      ];
      return (
        <Frame
          icon="signal"
          title={`${card.area}: ${label}`}
          tone={card.area_status === 'normal' ? undefined : 'alarm'}
        >
          <p>{card.message}</p>
          {card.eta && <p className="card-meta">Estimate: {card.eta}</p>}
        </Frame>
      );
    }
    case 'ticket':
      return (
        <Frame icon="ticket" title="Ticket opened" tone="soft">
          <p className="card-big">{String(card.ticket_id)}</p>
          <p>For {card.area}.</p>
        </Frame>
      );
    case 'handoff':
      return (
        <Frame icon="doc" title="Summary for the team" tone="alarm">
          <p className="card-text">{card.summary}</p>
          <p className="card-meta">
            Handoff {String(card.handoff_id)}. No one joins this call live.
          </p>
        </Frame>
      );
  }
}

export function CardStack({ cards }: { cards: Card[] }) {
  if (cards.length === 0) {
    return (
      <p className="empty">
        Account details, plan requests, outage status and tickets appear here as the agent finds
        them.
      </p>
    );
  }
  return (
    <div className="cards">
      {cards.map((card) => (
        <CardView key={card.id} card={card} />
      ))}
    </div>
  );
}
