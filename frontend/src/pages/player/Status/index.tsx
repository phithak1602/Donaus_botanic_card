// All error / status screens (docs/03 "ใช้คอมโพเนนต์ StatusScreen ทุกหน้า"): /err/:kind, /start/pay/failed,
// /join/invalid and 404. Design files: ErrQR, ErrReplay, ErrRunExpired, ErrOffline, ErrStationClosed,
// ErrCheckinExpired, ErrGroupCode, ErrNotFound, PayFailed.
import { useParams, useNavigate, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { StatusScreen, type StatusScreenProps } from '@/components/StatusScreen';
import { usePublicSettings } from '@/api/settings';
import { LastRunReviewInvite } from '../RunReview/ReviewInvite';

type Kind =
  | 'qr'
  | 'replay'
  | 'run-expired'
  | 'offline'
  | 'station-closed'
  | 'checkin-expired'
  | 'group-code'
  | 'not-found'
  | 'pay-failed'
  | 'location-denied'
  | 'location-unavailable'
  | 'out-of-zone';

/** API error code → status page kind (used by Scanner / Result when a call fails). */
export const KIND_FOR_ERROR: Record<string, Kind> = {
  QR_INVALID: 'qr',
  REPLAY_LIMIT: 'replay',
  RUN_EXPIRED: 'run-expired',
  NO_RUN: 'run-expired',
  OFFLINE: 'offline',
  STATION_CLOSED: 'station-closed',
  CHECKIN_EXPIRED: 'checkin-expired',
  GROUP_CODE_INVALID: 'group-code',
  NOT_FOUND: 'not-found',
  OUT_OF_ZONE: 'out-of-zone',
  LOCATION_REQUIRED: 'location-unavailable',
};

export default function Status({ kind: kindProp }: { kind?: Kind }) {
  const { t } = useTranslation();
  const params = useParams();
  const nav = useNavigate();
  const settings = usePublicSettings();
  const kind = (kindProp ?? params.kind ?? 'not-found') as Kind;
  const minutes = settings.data?.checkin_token_minutes ?? 30;
  const [qs] = useSearchParams();
  const station = Number(qs.get('station'));
  const scanAgain = Number.isInteger(station) && station > 0 ? `/scan?station=${station}` : '/scan';

  const P: Record<Kind, StatusScreenProps> = {
    qr: {
      heading: t('errqr_this_qr_won_t_work'),
      sub: t('errqr_scan_today_s_qr_on_the_station_s'),
      icon: 'qr',
      tone: 'warn',
      mascot: 'pruk',
      primary: t('errqr_scan_again'),
      primaryHref: '/scan',
      secondary: t('common_back_to_map'),
      secondaryHref: '/map',
    },
    replay: {
      heading: t('errreplay_3_tries_used'),
      sub: t('errreplay_your_best_card_is_saved'),
      icon: 'replay',
      tone: 'info',
      mascot: 'kulab',
      primary: t('errreplay_next_station'),
      primaryHref: '/map',
      secondary: t('common_see_cards'),
      secondaryHref: '/cards',
    },
    'run-expired': {
      heading: t('errrunexpired_this_run_has_ended'),
      sub: t('errrunexpired_cards_and_gp_are_safe'),
      icon: 'clock',
      tone: 'warn',
      mascot: 'cattleya',
      primary: t('errrunexpired_buy_a_new_run'),
      primaryHref: '/start/mode',
      secondary: t('common_see_cards'),
      secondaryHref: '/cards',
      children: <LastRunReviewInvite />,
    },
    offline: {
      heading: t('erroffline_no_internet'),
      sub: t('erroffline_reconnect_and_try_again'),
      icon: 'wifi',
      tone: 'err',
      mascot: 'bua',
      primary: t('common_try_again'),
      onPrimary: () => (navigator.onLine && history.length > 1 ? nav(-1) : location.reload()),
    },
    'station-closed': {
      heading: t('errstationclosed_station_closed_for_now'),
      sub: t('errstationclosed_try_another_station_first'),
      icon: 'closed',
      tone: 'warn',
      mascot: 'pruk',
      primary: t('errstationclosed_go_to_nearest_station'),
      primaryHref: '/map',
    },
    'checkin-expired': {
      heading: t('errcheckinexpired_h'),
      sub: t('errcheckinexpired_s_n', { min: minutes }),
      icon: 'clock',
      tone: 'warn',
      mascot: 'pruk',
      primary: t('errcheckinexpired_p'),
      primaryHref: '/scan',
      secondary: t('errcheckinexpired_2'),
      secondaryHref: '/map',
    },
    'group-code': {
      heading: t('errgroupcode_h'),
      sub: t('errgroupcode_s'),
      icon: 'qr',
      tone: 'warn',
      mascot: 'chompu',
      primary: t('errgroupcode_p'),
      primaryHref: '/join',
      secondary: t('errgroupcode_2'),
      secondaryHref: '/start/mode',
    },
    'not-found': {
      heading: t('errnotfound_h'),
      sub: t('errnotfound_s'),
      icon: 'card',
      tone: 'warn',
      mascot: 'pruk',
      primary: t('errnotfound_p'),
      primaryHref: '/',
      secondary: t('errnotfound_2'),
      secondaryHref: '/map',
    },
    'location-denied': {
      heading: t('errlocation_denied_h'),
      sub: t('errlocation_denied_s'),
      icon: 'closed',
      tone: 'warn',
      mascot: 'pruk',
      primary: t('common_try_again'),
      primaryHref: scanAgain,
      secondary: t('common_back_to_map'),
      secondaryHref: '/map',
    },
    'location-unavailable': {
      heading: t('errlocation_unavailable_h'),
      sub: t('errlocation_unavailable_s'),
      icon: 'clock',
      tone: 'warn',
      mascot: 'pruk',
      primary: t('common_try_again'),
      primaryHref: scanAgain,
      secondary: t('common_back_to_map'),
      secondaryHref: '/map',
    },
    'out-of-zone': {
      heading: t('erroutofzone_h'),
      sub: t('erroutofzone_s'),
      icon: 'closed',
      tone: 'warn',
      mascot: 'pruk',
      primary: t('erroutofzone_p'),
      primaryHref: '/map',
      secondary: t('errqr_scan_again'),
      secondaryHref: scanAgain,
    },
    'pay-failed': {
      heading: t('payfailed_payment_failed'),
      sub: t('payfailed_try_again_or_change_method'),
      icon: 'card',
      tone: 'err',
      mascot: 'chompu',
      primary: t('payfailed_try_again'),
      primaryHref: '/start/pay',
      secondary: t('payfailed_change_method'),
      secondaryHref: '/start/pay',
    },
  };
  return <StatusScreen {...(P[kind] ?? P['not-found'])} />;
}
