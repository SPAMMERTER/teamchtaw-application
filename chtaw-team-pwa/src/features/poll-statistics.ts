import type { Poll, User } from "@/types";
export function pollStatistics(poll: Poll) {
  const voters = new Set<string>(), byOption = new Map<string, Set<string>>();
  const options = new Set(poll.options.map(option => option.id));
  for (const vote of poll.votes) for (const id of new Set(vote.optionIds)) if (options.has(id)) {
    voters.add(vote.userId); const people = byOption.get(id) ?? new Set<string>(); people.add(vote.userId); byOption.set(id, people);
  }
  const participantCount = poll.participantCount ?? voters.size;
  const choices = poll.options.map(option => { const count = option.voteCount ?? byOption.get(option.id)?.size ?? 0; return { ...option, count, percent: participantCount ? Math.round(count / participantCount * 100) : 0 }; });
  return { participantCount, responseCount: poll.responseCount ?? choices.reduce((sum,option) => sum + option.count, 0), choices };
}
export function canReadPollVoters(poll: Poll, user?: Pick<User,"id"|"role">) {
  return !!user && !poll.anonymous && poll.canViewVoters !== false && (user.role === "ADMIN" || (user.role === "COLLABORATOR" && poll.authorId === user.id));
}
