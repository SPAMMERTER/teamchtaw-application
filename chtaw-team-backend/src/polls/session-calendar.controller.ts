import { Controller, Get, Header, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { CurrentUser } from "../auth/security";
import { AccessService, Actor, administrationOwner } from "../common/access";
import { PageDto } from "../common/query.dto";
import { PrismaService } from "../prisma/prisma.module";
import { IsOptional, Matches } from "class-validator";
import { calendarPhase } from "./calendar-phase";

export class CalendarQueryDto extends PageDto {
  @IsOptional()
  @Matches(/^[1-9]\d{3}-(0[1-9]|1[0-2])$/)
  month?: string;
}

@ApiTags("Personal calendar")
@ApiBearerAuth()
@Controller("calendar")
export class SessionCalendarController {
  constructor(private db: PrismaService, private access: AccessService) {}

  // No userId parameter: another user's calendar cannot be requested.
  @Get("me")
  @Header("Cache-Control", "private, no-store")
  list(@CurrentUser() actor: Actor, @Query() query: CalendarQueryDto) {
    return this.db.$transaction(async tx => {
      const user = await this.access.actor(tx, actor);
      const userId = user.role === "ADMIN" ? administrationOwner(user) : user.id;
      // Only the student view requests a month. Existing organizer responses stay unchanged.
      const month = user.role === "USER" ? query.month : undefined;
      const range = month ? {
        gte: new Date(`${month}-01T00:00:00+01:00`),
        lt: new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 1) - 3600000),
      } : undefined;
      const entries = await tx.sessionCalendarEntry.findMany({
        where: { userId, ...(range ? { selectedSlot: { startsAt: range } } : {}), session: { archivedAt: null, type: "SESSION", ...(user.role === "USER" ? {} : { authorId: userId }) } },
        include: { selectedSlot: { select: { id: true, label: true, startsAt: true, endsAt: true } }, session: { include: {
          author: { select: { id: true, firstName: true, lastName: true } },
          group: { select: { id: true, name: true } },
          groups: { include: { group: { select: { id: true, name: true } } } },
          options: { orderBy: { position: "asc" }, ...(month ? { take: 0 } : {}) },
        } } },
        orderBy: { id: "asc" }, take: query.limit + 1,
        ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
      });
      const now = Date.now();
      return {
        items: entries.slice(0, query.limit).map(({ session, selectedSlot, ...entry }) => ({
          ...entry,
          temporalStatus: calendarPhase(session.status === "CANCELLED", month ? (selectedSlot ? [selectedSlot] : []) : session.options.filter(slot => !entry.selectedSlotId || slot.id === entry.selectedSlotId), now),
          attendanceLocked: Boolean(session.attendanceLockedAt),
          title: session.question, description: session.description, organizer: session.author,
          groups: [...new Map([session.group, ...session.groups.map(row => row.group)].map(group => [group.id, group])).values()],
          slots: (month ? (selectedSlot ? [selectedSlot] : []) : session.options).filter(slot => !entry.selectedSlotId || slot.id === entry.selectedSlotId).map(slot => ({
            id: slot.id, label: slot.label, startsAt: slot.startsAt,
            endsAt: slot.endsAt ?? (slot.startsAt ? new Date(slot.startsAt.getTime() + 90 * 60000) : null),
          })),
        })),
        nextCursor: entries.length > query.limit ? entries[query.limit - 1]?.id : null,
      };
    });
  }
}
