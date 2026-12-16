import type { Metadata } from "next";
import { PageHeader } from "@/components/PageHeader";
import { Card } from "@/components/Card";
import {
  AccountEditForm,
  AddAccountForm,
  AddBlockerForm,
  AddFeedbackForm,
  BlockerStatusForm,
  FeedbackStatusForm,
} from "@/components/TrackerForms";
import { loadViewerSession } from "@/lib/tracker/page-session";

export const metadata: Metadata = { title: "Tracker" };

const notices: Record<string, string> = {
  saved: "Saved. Reload any page and the change is still here.",
  invalid: "That entry could not be saved. Check the fields and try again.",
  limit: "The tracker has reached its saved-record limit.",
  forbidden: "That record is not on this sign-in.",
};

export default async function TrackerPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = (await searchParams) ?? {};
  const noticeKey = typeof query.notice === "string" ? query.notice : "";
  const notice = notices[noticeKey];
  const session = await loadViewerSession();

  return (
    <main className="mx-auto max-w-5xl px-6 py-10">
      <PageHeader
        title="Tracker"
        subtitle="Add an account, record a blocker, or log product feedback. What you save is kept for this sign-in and used by the rest of the dashboard."
      />
      {session.simulated && (
        <p className="mb-6 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Preview viewer (simulated sign-in){session.viewerLabel ? `: ${session.viewerLabel}` : ""}. This is not a real sign-in.
        </p>
      )}
      {!session.signedIn && (
        <p className="rounded-lg border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-700">
          Sign in to see and save tracker records.
        </p>
      )}
      {session.signedIn && (
        <div className="space-y-8">
          {notice && (
            <p className="rounded-lg border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-800" role="status">
              {notice}
            </p>
          )}
          <p className="text-sm text-gray-600">
            Sample rows are labelled Account A onward. Saving a sample row keeps your edit and clears the sample mark on that row.
          </p>
          <Card>
            <h2 className="text-title font-semibold">Add an account</h2>
            <div className="mt-4">
              <AddAccountForm />
            </div>
          </Card>
          <Card>
            <h2 className="text-title font-semibold">Accounts</h2>
            {session.records.accounts.map((account) => (
              <AccountEditForm
                key={account.id}
                account={account}
                sample={session.records.sampleAccountIds.includes(account.id)}
              />
            ))}
          </Card>
          <Card>
            <h2 className="text-title font-semibold">Add a blocker</h2>
            <div className="mt-4">
              <AddBlockerForm accounts={session.records.accounts} />
            </div>
          </Card>
          <Card>
            <h2 className="text-title font-semibold">Blocker status</h2>
            <div className="mt-2">
              {session.records.blockers.map((blocker) => (
                <BlockerStatusForm
                  key={blocker.id}
                  blocker={blocker}
                  sample={session.records.sampleBlockerIds.includes(blocker.id)}
                  accountName={session.records.accounts.find((account) => account.id === blocker.accountId)?.name ?? blocker.accountId}
                />
              ))}
            </div>
          </Card>
          <Card>
            <h2 className="text-title font-semibold">Add product feedback</h2>
            <p className="mt-1 text-sm text-gray-600">Use a role label. Do not enter a personal name.</p>
            <div className="mt-4">
              <AddFeedbackForm accounts={session.records.accounts} />
            </div>
          </Card>
          <Card>
            <h2 className="text-title font-semibold">Feedback routing</h2>
            <div className="mt-2">
              {session.records.feedback.map((item) => (
                <FeedbackStatusForm
                  key={item.id}
                  item={item}
                  sample={session.records.sampleFeedbackIds.includes(item.id)}
                  accountName={session.records.accounts.find((account) => account.id === item.accountId)?.name ?? item.accountId}
                />
              ))}
            </div>
          </Card>
        </div>
      )}
    </main>
  );
}
