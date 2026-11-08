type CommunityFriendStatus = "online" | "offline";
export type CommunityPostType = "recipe" | "advice" | "experience" | "discussion";
export type CommunityContentStatus = "pending" | "approved" | "rejected";

export interface CommunityFriend {
  id: string;
  name: string;
  handle: string;
  status: CommunityFriendStatus;
  lastActiveAt: string;
}

export interface CommunityMessage {
  id: string;
  friendId: string;
  author: "self" | "friend";
  text: string;
  createdAt: string;
}

export interface CommunityRoomMessage {
  id: string;
  authorName: string;
  text: string;
  createdAt: string;
}

export interface CommunityPostComment {
  id: string;
  postId: string;
  authorName: string;
  text: string;
  createdAt: string;
}

export interface CommunityContentReport {
  id: string;
  targetType: "post" | "comment" | "progress";
  targetId: string;
  reason: string;
  reporterId?: string;
  reporterName: string;
  status: "open" | "reviewed" | "dismissed";
  createdAt: string;
  reviewedAt?: string | null;
  reviewedBy?: string | null;
}

export interface CommunityPost {
  id: string;
  type: CommunityPostType;
  title: string;
  body: string;
  ingredients: string[];
  authorId?: string;
  authorName: string;
  status: CommunityContentStatus;
  moderationReason?: string | null;
  reviewedAt?: string | null;
  reviewedBy?: string | null;
  publishedAt?: string | null;
  createdAt: string;
  likes: number;
}

export interface CommunityProgressCard {
  id: string;
  authorName: string;
  metricLabel: string;
  metricValue: string;
  caption: string;
  createdAt: string;
  likes: number;
}

export interface CommunityPublicProfile {
  userId: string;
  displayName: string;
  handle: string;
}

export interface OwnCommunityProfile extends CommunityPublicProfile {
  discoverable: boolean;
  updatedAt: string;
}

export interface CommunityConnection {
  id: string;
  requestId: string | null;
  peer: { userId: string; displayName: string | null; handle: string | null };
  state: string;
  incoming: boolean;
  blocked: boolean;
  blockedByMe: boolean;
  canMessage: boolean;
  conversationId: string | null;
  unread: number;
  updatedAt: string;
}

export interface DirectCommunityMessage {
  id: string;
  conversationId: string;
  sequence: number;
  senderId: string;
  clientMessageId: string;
  text: string;
  createdAt: string;
  deleted: boolean;
}

export interface CommunityResultPage<T> {
  items: T[];
  nextCursor: string | null;
}

export interface CommunityMessagesPage extends CommunityResultPage<DirectCommunityMessage> {
  peerReadSequence: number;
  canMessage: boolean;
  actorId: string;
}
