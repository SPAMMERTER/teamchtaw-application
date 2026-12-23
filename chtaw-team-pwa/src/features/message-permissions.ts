import type { Message, User } from "@/types";

export function canDeleteMessage(actor: Pick<User, "id" | "role"> | undefined, message: Pick<Message, "authorId">) {
  return actor?.role === "ADMIN" || (
    (actor?.role === "USER" || actor?.role === "COLLABORATOR") && message.authorId === actor.id
  );
}
