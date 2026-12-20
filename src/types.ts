export type UserRole = 'student' | 'staff' | 'admin';

export interface UserProfile {
  id: number;
  email: string;
  fullName: string;
  role: UserRole;
  memberId: string;
  department: string;
  phone: string | null;
  isActive: boolean;
  isPrimaryAdmin: boolean;
  createdAt: string;
}

export interface ComplaintHistoryItem {
  id: number;
  complaintId: number;
  previousStatus: string | null;
  newStatus: string;
  updatedById: number;
  updatedByName: string;
  updatedByRole: string;
  remarks: string | null;
  createdAt: string;
}

export interface FeedbackItem {
  id: number;
  complaintId: number;
  complaintRef?: string;
  complaintTitle?: string;
  reporterId: number;
  reporterName?: string;
  department?: string;
  rating: number;
  satisfactionLevel: string;
  comments: string;
  createdAt: string;
}

export interface ComplaintItem {
  id: number;
  referenceId: string;
  reporterId: number;
  reporterName: string;
  reporterMemberId: string;
  reporterRole: UserRole;
  title: string;
  description: string;
  category: string;
  department: string;
  location: string;
  priority: 'Low' | 'Medium' | 'High' | 'Urgent';
  status: 'Submitted' | 'Under Review' | 'Assigned' | 'In Progress' | 'Resolved' | 'Rejected';
  assignedStaffId: number | null;
  assignedStaffName?: string | null;
  assignedStaffEmail?: string | null;
  adminRemarks: string | null;
  staffProgressRemarks: string | null;
  proposedResolution: string | null;
  resolutionDetails: string | null;
  rejectionReason: string | null;
  imageFilename: string | null;
  imageOriginalName: string | null;
  aiCategory: string | null;
  aiPriority: string | null;
  aiDepartment: string | null;
  aiSummary: string | null;
  aiDuplicateRef: string | null;
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
  hasFeedback?: boolean;
}

export interface NotificationItem {
  id: number;
  recipientId: number;
  complaintId: number | null;
  complaintRef: string | null;
  title: string;
  message: string;
  type: string;
  isRead: boolean;
  createdAt: string;
}

export interface EmailDeliveryLog {
  id: number;
  complaintId: number | null;
  recipientEmail: string;
  subject: string;
  status: string;
  dedupeKey: string;
  attempts: number;
  providerMessageId: string | null;
  errorMessage: string | null;
  createdAt: string;
}

export interface AuditLogItem {
  id: number;
  actorId: number | null;
  actorEmail: string | null;
  actorRole: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  details: string | null;
  ipAddress: string | null;
  createdAt: string;
}

export interface AdminInvitationItem {
  id: number;
  email: string;
  fullName: string;
  invitedByName?: string;
  expiresAt: string;
  acceptedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

export interface PublicStats {
  totalComplaints: number;
  resolvedComplaints: number;
  activeDepartments: number;
  registeredMembers: number;
  staffRegistrationEnabled: boolean;
  hasAdminAccount: boolean;
}

export interface AdminReportsData {
  summary: {
    total: number;
    submitted: number;
    underReview: number;
    assigned: number;
    inProgress: number;
    resolved: number;
    rejected: number;
    urgent: number;
    pending: number;
    students: number;
    staff: number;
    admins: number;
    averageRating: number;
    feedbackCount: number;
  };
  byDepartment: Array<{ name: string; count: number; resolved: number }>;
  byCategory: Array<{ name: string; count: number }>;
  byPriority: Array<{ name: string; count: number }>;
  byMonth: Array<{ month: string; total: number; resolved: number }>;
  staffWorkload: Array<{ id: number; name: string; department: string; assigned: number; resolved: number }>;
  ratingDistribution: Array<{ rating: number; count: number }>;
}

export interface AIAnalysisResult {
  suggestedCategory: string;
  recommendedPriority: 'Low' | 'Medium' | 'High' | 'Urgent';
  recommendedDepartment: string;
  summary: string;
  potentialDuplicateRef: string | null;
  rationale: string;
}
