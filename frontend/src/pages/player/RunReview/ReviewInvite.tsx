import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { R } from '@/app/paths';
import { currentLang, fmtNum } from '@/i18n';
import { useMyRuns } from '@/api/me';
import { useRunReview } from '@/api/review';
import { buttonGreen, cream, forest, gold } from '@/theme/themeA';

interface ReviewInviteProps {
  runId: number | null;
}

export default function ReviewInvite({ runId }: ReviewInviteProps) {
  const { t } = useTranslation();
  const review = useRunReview(runId);
  if (!runId || !review.data?.can_review) return null;
  return (
    <Link
      to={`${R.RunReview}?run=${runId}`}
      style={{
        position: 'relative',
        alignSelf: 'stretch',
        minHeight: 52,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '6px 16px',
        borderRadius: 999,
        background: cream,
        color: forest,
        border: `3px solid ${gold}`,
        boxShadow: `0 3px 0 ${buttonGreen}`,
        boxSizing: 'border-box',
        fontFamily: "Prompt, 'Noto Sans SC', sans-serif",
        fontWeight: 800,
        fontSize: 18,
        lineHeight: 1.4,
        textAlign: 'center',
        textDecoration: 'none',
      }}
    >
      {t('runreview_invite', { gp: fmtNum(review.data.gp, currentLang()) })}
    </Link>
  );
}

export function LastRunReviewInvite() {
  const runs = useMyRuns();
  const last = (runs.data?.items ?? [])
    .filter((r) => r.status === 'expired')
    .reduce<number | null>((max, r) => (max == null || r.id > max ? r.id : max), null);
  return <ReviewInvite runId={last} />;
}
