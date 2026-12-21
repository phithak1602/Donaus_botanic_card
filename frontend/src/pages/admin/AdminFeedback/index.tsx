import { useFeedbackSummary } from '@/api/adminFeedback';
import { useSessionExpired } from '../_shared/AdminShell';
import { AdminShell, TOURS, useDateRange, useShellHead } from '../_shared/kit';
import Comments from './Comments';
import Summary from './Summary';
import { useFeedbackView } from './view';

export default function AdminFeedback() {
  return (
    <AdminShell active="feedback" title="ความเห็นผู้เล่น" tour={TOURS.feedback}>
      <Feedback />
    </AdminShell>
  );
}

function Feedback() {
  const { range, setRange, today } = useDateRange();
  const [view, setView] = useFeedbackView();
  const summary = useFeedbackSummary(range);
  useSessionExpired(summary.error);
  useShellHead({ updatedAt: summary.dataUpdatedAt || undefined });
  return (
    <>
      <Summary
        data={summary.data}
        error={summary.error}
        retrying={summary.isFetching}
        onRetry={() => void summary.refetch()}
        range={range}
        today={today}
        onRange={setRange}
      />
      <Comments range={range} view={view} nobody={summary.data?.reviews === 0} onView={setView} />
    </>
  );
}
