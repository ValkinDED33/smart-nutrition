import type { Product } from "./product";
import type { User, UserRole } from "./user";

type ProductModerationStatus = "pending" | "approved" | "rejected";

export interface AccessOverview {
  role: UserRole;
  twoFactorEnabled: boolean;
  twoFactorRequired: boolean;
  permissions: {
    moderateContent: boolean;
    reviewReports: boolean;
    reviewCatalog: boolean;
    manageModerators: boolean;
    manageAdmins: boolean;
    banUsers: boolean;
    manageSystem: boolean;
    viewAuditLogs: boolean;
    accessAdminCenter: boolean;
  };
}

export interface CatalogProductItem extends Product {
  ownerUserId: string;
  status: ProductModerationStatus;
  createdAt: string;
  updatedAt: string;
  approvedAt: string | null;
  approvedByUserId: string | null;
  rejectionReason: string | null;
  version: number;
}

export interface CatalogProductSubmissionPayload {
  requestId?: string;
  name: string;
  calories: number;
  protein: number;
  fat: number;
  carbs: number;
  brand?: string;
  barcode?: string;
  category?: string;
  imageUrl?: string;
  unit?: "g" | "ml" | "piece";
}

export interface CatalogSubmissionResponse {
  acknowledgedRequestId: string;
  item: CatalogProductItem;
  possibleDuplicates: CatalogProductItem[];
}

export interface AuditLogEntry {
  id: string;
  actorUserId: string | null;
  actorRole: UserRole;
  action: string;
  targetType: string | null;
  targetId: string | null;
  details: Record<string, unknown> | null;
  createdAt: string;
}

export interface AdminUserSummary extends User {
  createdAt: string;
  lastSessionAt: string | null;
  hasActiveSession: boolean;
}

export interface AdminPlatformStats {
  usersTotal: number;
  usersActive: number;
  usersOnline: number;
  usersNewThisWeek: number;
  usersBanned: number;
  aiRequestsTotal: number;
  productsTotal: number;
  productsPending: number;
  reportsOpen: number;
  suspiciousAccounts: number;
  photoAnalysesTotal: number | null;
}

export interface ContentReportItem {
  id: string;
  source?: "community";
  reporterUserId: string | null;
  reporterName: string;
  targetType: string;
  targetId: string;
  reason: string;
  status: "open" | "reviewed" | "dismissed";
  createdAt: string;
}

export interface ContentReportsPage {
  items: ContentReportItem[];
  nextCommunityCursor: string | null;
  canReviewCommunity: boolean;
}

export interface CommunityReportDetail extends ContentReportItem {
  canDecide: boolean;
  evidence: { type: "message"; text: string; createdAt: string } |
    { type: "profile"; displayName: string; handle: string } | null;
  reviewedAt: string | null;
  reviewNote: string | null;
}

export interface ContentReportPayload {
  targetType: "post" | "comment" | "progress" | "recipe" | "meal";
  targetId: string;
  reason: string;
  reporterName?: string;
}
