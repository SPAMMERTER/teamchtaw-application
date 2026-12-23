import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { AccessService, Actor } from "../common/access";
import { PrismaService } from "../prisma/prisma.module";
import { EstablishmentDto } from "./establishments.dto";
import { lockSchools, matchingSchool, normalizeSchoolName } from "./student-schools.service";

@Injectable()
export class EstablishmentsService {
  constructor(private db: PrismaService, private access: AccessService) {}

  private async asAdmin<T>(actor: Actor, run: (tx: Prisma.TransactionClient) => Promise<T>) {
    try {
      return await this.db.$transaction(async tx => {
        await this.access.actor(tx, actor, true, true);
        await lockSchools(tx);
        return run(tx);
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === "P2002") throw new ConflictException("Un établissement portant ce nom existe déjà.");
        if (error.code === "P2025") throw new NotFoundException("Établissement introuvable.");
        if (error.code === "P2003") throw new ConflictException("Une référence à cet établissement empêche sa suppression. Actualisez la page et réessayez.");
      }
      throw error;
    }
  }

  list(actor: Actor) {
    return this.asAdmin(actor, async tx => (await tx.establishment.findMany({
      select: { id: true, name: true, _count: { select: { students: true } } },
      orderBy: [{ name: "asc" }, { id: "asc" }],
    })).map(({ _count, ...school }) => ({ ...school, linkedAccounts: _count.students })));
  }
  get(actor: Actor, id: string) {
    return this.asAdmin(actor, async tx => {
      const { _count, ...school } = await tx.establishment.findUniqueOrThrow({
        where: { id }, select: { id: true, name: true, _count: { select: { students: true } } },
      });
      return { ...school, linkedAccounts: _count.students };
    });
  }
  create(actor: Actor, dto: EstablishmentDto) {
    return this.asAdmin(actor, async tx => {
      if (await matchingSchool(tx, dto.name)) throw new ConflictException("Un établissement portant ce nom existe déjà.");
      return tx.establishment.create({ data: { name: normalizeSchoolName(dto.name) } });
    });
  }
  update(actor: Actor, id: string, dto: EstablishmentDto) {
    return this.asAdmin(actor, async tx => {
      const existing = await matchingSchool(tx, dto.name);
      if (existing && existing.id !== id) throw new ConflictException("Un établissement portant ce nom existe déjà.");
      return tx.establishment.update({ where: { id }, data: { name: normalizeSchoolName(dto.name) } });
    });
  }
  remove(actor: Actor, id: string, expectedLinkedAccounts?: number) {
    return this.asAdmin(actor, async tx => {
      // The school lock serializes enrollment, suggestion review and this deletion.
      // A row lock also prevents a new foreign key reference while detaching users.
      const rows = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "Establishment" WHERE id = ${id}::uuid FOR UPDATE`;
      if (!rows.length) throw new NotFoundException("Établissement introuvable.");
      const linkedAccounts = await tx.user.count({ where: { establishmentId: id } });
      if (expectedLinkedAccounts !== undefined && linkedAccounts !== expectedLinkedAccounts)
        throw new ConflictException("Le nombre de comptes liés a changé. Rouvrez la confirmation pour vérifier le nouveau total.");
      const detached = await tx.user.updateMany({ where: { establishmentId: id }, data: { establishmentId: null } });
      if (detached.count !== linkedAccounts) throw new ConflictException("Le nombre de comptes liés a changé. Réessayez.");
      // Approved suggestions are retained, but must not reference a deleted school.
      await tx.establishmentSuggestion.updateMany({ where: { establishmentId: id }, data: { establishmentId: null } });
      await tx.establishment.delete({ where: { id } });
      return { detachedAccounts: detached.count };
    });
  }
}
