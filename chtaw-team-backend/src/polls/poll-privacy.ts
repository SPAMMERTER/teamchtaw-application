type Viewer = { id: string; role: string };
type RecordValue = Record<string, unknown>;
const record = (value: unknown): value is RecordValue => !!value && typeof value === "object" && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
// Apply only at transport boundaries. Domain events retain their canonical
// payload so each recipient receives the projection authorized for that user.
export function pollAudiencePayload(value: unknown, viewer?: Viewer): unknown {
  if (Array.isArray(value)) return value.map(item => pollAudiencePayload(item, viewer));
  if (!record(value)) return value;
  if (typeof value.authorId === "string" && typeof value.question === "string" && typeof value.singleChoice === "boolean" && Array.isArray(value.options) && Array.isArray(value.votes) && value.votes.every(v => record(v) && typeof v.userId === "string" && Array.isArray(v.optionIds))) {
    const votes = value.votes as { userId: string; optionIds: string[] }[];
    const options = value.options as RecordValue[];
    const ids = new Set(options.map(option => option.id));
    const voters = new Set<string>(), counts = new Map<unknown, Set<string>>();
    for (const vote of votes) for (const option of new Set(vote.optionIds)) if (ids.has(option)) {
      voters.add(vote.userId); const members = counts.get(option) ?? new Set<string>(); members.add(vote.userId); counts.set(option, members);
    }
    const canViewVoters = !!viewer && value.anonymous !== true && (viewer.role === "ADMIN" || (viewer.role === "COLLABORATOR" && viewer.id === value.authorId));
    const mapped = options.map(option => ({ ...option, voteCount: typeof option.voteCount === "number" ? option.voteCount : counts.get(option.id)?.size ?? 0 }));
    return { ...value, options: mapped,
      participantCount: typeof value.participantCount === "number" ? value.participantCount : voters.size,
      responseCount: typeof value.responseCount === "number" ? value.responseCount : mapped.reduce((n, option) => n + option.voteCount, 0),
      canViewVoters, votes: canViewVoters ? votes : votes.filter(vote => vote.userId === viewer?.id),
      participationLockedUserIds: Array.isArray(value.participationLockedUserIds) ? value.participationLockedUserIds.filter(id => canViewVoters || id === viewer?.id) : [],
    };
  }
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, pollAudiencePayload(item, viewer)]));
}
