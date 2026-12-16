import { blockerCategoryLabel, productAreaLabel, routingLabel } from "@/lib/list-filters";
import {
  blockerSchema,
  feedbackItemSchema,
  personaSchema,
  type Account,
  type Blocker,
  type FeedbackItem,
} from "@/lib/schema";

const field =
  "mt-1 block w-full rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm text-gray-700 shadow-sm focus:border-violet-500 focus:outline-none focus:ring-1 focus:ring-focus";
const labelClass = "block text-xs font-semibold uppercase text-gray-500";
const button =
  "inline-flex items-center rounded-lg bg-violet-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-violet-700 focus:outline-none focus:ring-2 focus:ring-focus";

function Hidden({ intent, returnTo }: { intent: string; returnTo?: string }) {
  return (
    <>
      <input type="hidden" name="intent" value={intent} />
      <input type="hidden" name="returnTo" value={returnTo ?? "/tracker"} />
    </>
  );
}

export function AddAccountForm() {
  return (
    <form method="post" action="/tracker/update" className="grid gap-4 sm:grid-cols-2">
      <Hidden intent="create-account" />
      <div>
        <label className={labelClass} htmlFor="new-account-name">Account label</label>
        <input id="new-account-name" name="name" required maxLength={80} className={field} placeholder="Account F" />
      </div>
      <div>
        <label className={labelClass} htmlFor="new-account-type">Type</label>
        <select id="new-account-type" name="type" className={field} defaultValue="law_firm">
          <option value="law_firm">Law firm</option>
          <option value="in_house">In-house team</option>
        </select>
      </div>
      <div>
        <label className={labelClass} htmlFor="new-account-seats">Licensed seats</label>
        <input id="new-account-seats" name="seats" type="number" required min={1} max={100000} defaultValue={10} className={field} />
      </div>
      <div>
        <label className={labelClass} htmlFor="new-account-active">Active users</label>
        <input id="new-account-active" name="activeUsers" type="number" required min={0} max={100000} defaultValue={0} className={field} />
      </div>
      <div>
        <label className={labelClass} htmlFor="new-account-renewal">Renewal date</label>
        <input id="new-account-renewal" name="renewalDate" type="date" required defaultValue="2027-06-01" className={field} />
      </div>
      <div className="flex items-end">
        <button type="submit" className={button}>Add account</button>
      </div>
    </form>
  );
}

export function AccountEditForm({ account, sample }: { account: Account; sample: boolean }) {
  return (
    <form method="post" action="/tracker/update" className="mt-4 grid gap-3 border-t border-gray-100 pt-4 sm:grid-cols-2">
      <Hidden intent="update-account" />
      <input type="hidden" name="id" value={account.id} />
      <div className="sm:col-span-2 flex flex-wrap items-center gap-2">
        <h3 className="text-heading font-semibold text-gray-900">{account.name}</h3>
        {sample ? <span className="rounded bg-amber-50 px-1.5 py-0.5 text-xs font-medium text-amber-800">Sample</span> : <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-xs font-medium text-emerald-800">Saved</span>}
      </div>
      <div>
        <label className={labelClass} htmlFor={`name-${account.id}`}>Label</label>
        <input id={`name-${account.id}`} name="name" required maxLength={80} defaultValue={account.name} className={field} />
      </div>
      <div>
        <label className={labelClass} htmlFor={`type-${account.id}`}>Type</label>
        <select id={`type-${account.id}`} name="type" defaultValue={account.type} className={field}>
          <option value="law_firm">Law firm</option>
          <option value="in_house">In-house team</option>
        </select>
      </div>
      <div>
        <label className={labelClass} htmlFor={`seats-${account.id}`}>Licensed seats</label>
        <input id={`seats-${account.id}`} name="seats" type="number" required min={1} max={100000} defaultValue={account.seats} className={field} />
      </div>
      <div>
        <label className={labelClass} htmlFor={`active-${account.id}`}>Active users</label>
        <input id={`active-${account.id}`} name="activeUsers" type="number" required min={0} max={100000} defaultValue={account.activeUsers} className={field} />
      </div>
      <div>
        <label className={labelClass} htmlFor={`renewal-${account.id}`}>Renewal date</label>
        <input id={`renewal-${account.id}`} name="renewalDate" type="date" required defaultValue={account.renewalDate} className={field} />
      </div>
      <div className="flex items-end">
        <button type="submit" className={button}>Save account</button>
      </div>
      <p className="sm:col-span-2 text-xs text-gray-500">
        The health score uses these totals. Practice-group counts stay as recorded.
      </p>
    </form>
  );
}

export function AddBlockerForm({ accounts }: { accounts: Account[] }) {
  return (
    <form method="post" action="/tracker/update" className="grid gap-4 sm:grid-cols-2">
      <Hidden intent="create-blocker" />
      <div>
        <label className={labelClass} htmlFor="new-blocker-account">Account</label>
        <select id="new-blocker-account" name="accountId" className={field} required>
          {accounts.map((account) => (
            <option key={account.id} value={account.id}>{account.name}</option>
          ))}
        </select>
      </div>
      <div>
        <label className={labelClass} htmlFor="new-blocker-category">Category</label>
        <select id="new-blocker-category" name="category" className={field} defaultValue="training_gap">
          {blockerSchema.shape.category.options.map((category) => (
            <option key={category} value={category}>{blockerCategoryLabel[category]}</option>
          ))}
        </select>
      </div>
      <div>
        <label className={labelClass} htmlFor="new-blocker-severity">Severity</label>
        <select id="new-blocker-severity" name="severity" className={field} defaultValue="medium">
          <option value="low">Low</option>
          <option value="medium">Medium</option>
          <option value="high">High</option>
        </select>
      </div>
      <div>
        <label className={labelClass} htmlFor="new-blocker-status">Status</label>
        <select id="new-blocker-status" name="status" className={field} defaultValue="open">
          <option value="open">Open</option>
          <option value="in_progress">In progress</option>
          <option value="resolved">Resolved</option>
        </select>
      </div>
      <div className="sm:col-span-2">
        <label className={labelClass} htmlFor="new-blocker-action">Re-engagement action</label>
        <input id="new-blocker-action" name="reEngagementAction" required maxLength={1000} className={field} />
      </div>
      <div className="sm:col-span-2">
        <label className={labelClass} htmlFor="new-blocker-follow">Workshop follow-up</label>
        <input id="new-blocker-follow" name="workshopFollowUp" required maxLength={1000} className={field} />
      </div>
      <div>
        <button type="submit" className={button}>Add blocker</button>
      </div>
    </form>
  );
}

export function BlockerStatusForm({ blocker, accountName, sample }: { blocker: Blocker; accountName: string; sample: boolean }) {
  return (
    <form method="post" action="/tracker/update" className="flex flex-wrap items-end gap-3 border-t border-gray-100 py-3 first:border-t-0">
      <Hidden intent="update-blocker" />
      <input type="hidden" name="id" value={blocker.id} />
      <div className="min-w-40 grow">
        <p className="text-sm font-medium text-gray-900">{accountName}</p>
        <p className="text-xs text-gray-500">{blockerCategoryLabel[blocker.category]} · {blocker.severity}{sample ? " · sample" : ""}</p>
      </div>
      <div>
        <label className={labelClass} htmlFor={`blocker-status-${blocker.id}`}>Status</label>
        <select id={`blocker-status-${blocker.id}`} name="status" defaultValue={blocker.status} className={field}>
          <option value="open">Open</option>
          <option value="in_progress">In progress</option>
          <option value="resolved">Resolved</option>
        </select>
      </div>
      <button type="submit" className={button}>Save status</button>
    </form>
  );
}

export function AddFeedbackForm({ accounts }: { accounts: Account[] }) {
  return (
    <form method="post" action="/tracker/update" className="grid gap-4 sm:grid-cols-2">
      <Hidden intent="create-feedback" />
      <div>
        <label className={labelClass} htmlFor="new-feedback-account">Account</label>
        <select id="new-feedback-account" name="accountId" className={field} required>
          {accounts.map((account) => (
            <option key={account.id} value={account.id}>{account.name}</option>
          ))}
        </select>
      </div>
      <div>
        <label className={labelClass} htmlFor="new-feedback-role">Role label</label>
        <select id="new-feedback-role" name="sourcePersona" className={field} defaultValue="Associate">
          {personaSchema.shape.role.options.map((role) => (
            <option key={role} value={role}>{role}</option>
          ))}
        </select>
      </div>
      <div>
        <label className={labelClass} htmlFor="new-feedback-area">Product area</label>
        <select id="new-feedback-area" name="productArea" className={field} defaultValue="review">
          {feedbackItemSchema.shape.productArea.options.map((area) => (
            <option key={area} value={area}>{productAreaLabel[area]}</option>
          ))}
        </select>
      </div>
      <div>
        <label className={labelClass} htmlFor="new-feedback-severity">Severity</label>
        <select id="new-feedback-severity" name="severity" className={field} defaultValue="medium">
          <option value="low">Low</option>
          <option value="medium">Medium</option>
          <option value="high">High</option>
        </select>
      </div>
      <div>
        <label className={labelClass} htmlFor="new-feedback-theme">Theme</label>
        <input id="new-feedback-theme" name="theme" required maxLength={80} className={field} />
      </div>
      <div>
        <label className={labelClass} htmlFor="new-feedback-status">Routing</label>
        <select id="new-feedback-status" name="status" className={field} defaultValue="new">
          {feedbackItemSchema.shape.status.options.map((status) => (
            <option key={status} value={status}>{routingLabel[status]}</option>
          ))}
        </select>
      </div>
      <div className="sm:col-span-2">
        <label className={labelClass} htmlFor="new-feedback-text">Note</label>
        <textarea id="new-feedback-text" name="text" required maxLength={1000} rows={3} className={field} />
      </div>
      <div>
        <button type="submit" className={button}>Add feedback</button>
      </div>
    </form>
  );
}

export function FeedbackStatusForm({ item, accountName, sample }: { item: FeedbackItem; accountName: string; sample: boolean }) {
  return (
    <form method="post" action="/tracker/update" className="flex flex-wrap items-end gap-3 border-t border-gray-100 py-3 first:border-t-0">
      <Hidden intent="update-feedback" />
      <input type="hidden" name="id" value={item.id} />
      <div className="min-w-48 grow">
        <p className="text-sm font-medium text-gray-900">{accountName}</p>
        <p className="text-xs text-gray-600">{item.text}</p>
        <p className="text-xs text-gray-500">{item.sourcePersona} · {productAreaLabel[item.productArea]}{sample ? " · sample" : ""}</p>
      </div>
      <div>
        <label className={labelClass} htmlFor={`feedback-status-${item.id}`}>Routing</label>
        <select id={`feedback-status-${item.id}`} name="status" defaultValue={item.status} className={field}>
          {feedbackItemSchema.shape.status.options.map((status) => (
            <option key={status} value={status}>{routingLabel[status]}</option>
          ))}
        </select>
      </div>
      <button type="submit" className={button}>Save routing</button>
    </form>
  );
}
