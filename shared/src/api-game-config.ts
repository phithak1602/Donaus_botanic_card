import type { ConfigIssue, ConfigTarget, GameConfig, GameReference, ParamSpec } from './rules/gameConfig';
import type { GameId, Mode } from './types';

export interface AdminGameConfigListRow {
  target: ConfigTarget;
  name_th: string;
  game: GameId;
  fallback_game: GameId | null;
  live_version_no: number;
  pending: { version_no: number; effective_at: string } | null;
  has_draft: boolean;
  active: boolean;
  force_fallback: boolean;
}

export interface AdminConfigVersion {
  version_no: number;
  config: GameConfig;
  effective_at: string;
  cancelled_at: string | null;
  note: string | null;
  created_by_name: string | null;
  created_at: string;
  source_version_no: number | null;
}

export interface AdminConfigDraft {
  config: GameConfig;
  base_version_no: number;
  revision: number;
  updated_by_name: string | null;
  updated_at: string;
  warnings: ConfigIssue[];
  reference: GameReference;
}

export interface AdminConfigStat {
  plays: number;
  avg_step: number;
}

export interface AdminGameConfigCard {
  template_id: number;
  plant_name_th: string;
  review_status: string;
}

export interface AdminGameConfigDetail {
  target: ConfigTarget;
  name_th: string;
  live: AdminConfigVersion;
  pending: AdminConfigVersion | null;
  draft: AdminConfigDraft | null;
  specs: Partial<Record<GameId, ParamSpec[]>>;
  fallback_options: GameId[];
  stats: Record<number, Partial<Record<Mode, AdminConfigStat>>>;
  card: AdminGameConfigCard | null;
}

export interface AdminConfigPublish {
  base_version_no: number;
  revision: number;
  effective: 'now' | 'midnight';
  note?: string;
}

export interface AdminConfigReuse {
  effective: 'now' | 'midnight';
  note?: string;
}

export interface AdminConfigDraftBody {
  config: GameConfig;
  revision: number | null;
}

export interface AdminConfigVersionsPage {
  versions: AdminConfigVersion[];
  has_more: boolean;
}
