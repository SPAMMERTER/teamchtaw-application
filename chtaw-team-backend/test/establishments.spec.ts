import "reflect-metadata";
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { ForbiddenException, NotFoundException, ConflictException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { EstablishmentDto } from "../src/establishments/establishments.dto";
import { EstablishmentsService } from "../src/establishments/establishments.service";
import { Actor } from "../src/common/access";

describe("Establishments validation and service boundary", () => {
  it.each([undefined, null, "", " \t\n ", 42, [], "a".repeat(121)])("rejects an invalid name (%p)", async name => {
    const dto = plainToInstance(EstablishmentDto, { name });
    expect((await validate(dto)).length).toBeGreaterThan(0);
  });
  it("trims without changing the business name or adding fields", async () => {
    const dto = plainToInstance(EstablishmentDto, { name: "  Lycée Pilote de Tunis  " });
    expect(await validate(dto)).toHaveLength(0);
    expect(dto.name).toBe("Lycée Pilote de Tunis");
  });
  it("rejects extra business fields", async () => {
    const dto = plainToInstance(EstablishmentDto, { name: "Lycée", address: "Forbidden" });
    expect((await validate(dto, { whitelist: true, forbidNonWhitelisted: true })).length).toBeGreaterThan(0);
  });
  it("rechecks administrator access before every database operation", async () => {
    const table = { findMany: jest.fn(), findUniqueOrThrow: jest.fn(), create: jest.fn(), update: jest.fn(), delete: jest.fn() };
    const tx = { establishment: table };
    const access = { actor: jest.fn().mockRejectedValue(new ForbiddenException()) };
    const db = { $transaction: async (run: (tx: unknown) => unknown) => run(tx) };
    const service = new EstablishmentsService(db as never, access as never);
    const actor = { id: "fixture" } as Actor;
    for (const operation of [() => service.list(actor), () => service.get(actor, "id"), () => service.create(actor, { name: "School" }), () => service.update(actor, "id", { name: "School" }), () => service.remove(actor, "id")]) {
      await expect(operation()).rejects.toBeInstanceOf(ForbiddenException);
      expect(access.actor).toHaveBeenLastCalledWith(tx, actor, true, true);
    }
    for (const method of Object.values(table)) expect(method).not.toHaveBeenCalled();
  });
  it.each([["P2002", ConflictException], ["P2025", NotFoundException]] as const)("maps %s to a useful HTTP error", async (code, errorType) => {
    const db = { $transaction: jest.fn().mockRejectedValue(new Prisma.PrismaClientKnownRequestError("Fixture", { code, clientVersion: "test" })) };
    const service = new EstablishmentsService(db as never, {} as never);
    await expect(service.update({} as Actor, "id", { name: "School" })).rejects.toBeInstanceOf(errorType);
  });
  it.each([0, 2, 3])("detaches %i linked accounts before deleting the school", async count => {
    const order: string[] = [];
    const tx = {
      $executeRaw: jest.fn(), $queryRaw: jest.fn().mockResolvedValue([{ id: "school" }]),
      user: { count: jest.fn().mockResolvedValue(count), updateMany: jest.fn().mockImplementation(() => { order.push("detach users"); return { count }; }), delete: jest.fn() },
      establishmentSuggestion: { updateMany: jest.fn().mockImplementation(() => { order.push("detach suggestions"); return { count: 1 }; }) },
      establishment: { delete: jest.fn().mockImplementation(() => { order.push("delete school"); return { id: "school" }; }) },
    };
    const db = { $transaction: (run: (tx: unknown) => unknown) => run(tx) };
    const service = new EstablishmentsService(db as never, { actor: jest.fn() } as never);
    await expect(service.remove({ id: "admin" } as Actor, "school", count)).resolves.toEqual({ detachedAccounts: count });
    expect(tx.user.updateMany).toHaveBeenCalledWith({ where: { establishmentId: "school" }, data: { establishmentId: null } });
    expect(tx.establishmentSuggestion.updateMany).toHaveBeenCalledWith({ where: { establishmentId: "school" }, data: { establishmentId: null } });
    expect(order).toEqual(["detach users", "detach suggestions", "delete school"]);
    expect(tx.user.delete).not.toHaveBeenCalled();
  });
  it("rejects a changed account count before detaching anyone", async () => {
    const tx = { $executeRaw: jest.fn(), $queryRaw: jest.fn().mockResolvedValue([{ id: "school" }]),
      user: { count: jest.fn().mockResolvedValue(2), updateMany: jest.fn() }, establishment: { delete: jest.fn() } };
    const service = new EstablishmentsService({ $transaction: (run: (tx: unknown) => unknown) => run(tx) } as never, { actor: jest.fn() } as never);
    await expect(service.remove({ id: "admin" } as Actor, "school", 1)).rejects.toBeInstanceOf(ConflictException);
    expect(tx.user.updateMany).not.toHaveBeenCalled();
    expect(tx.establishment.delete).not.toHaveBeenCalled();
  });
  it("propagates a deletion failure after detachment so the transaction can roll back", async () => {
    const tx = { $executeRaw: jest.fn(), $queryRaw: jest.fn().mockResolvedValue([{ id: "school" }]),
      user: { count: jest.fn().mockResolvedValue(1), updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      establishmentSuggestion: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
      establishment: { delete: jest.fn().mockRejectedValue(Error("Database deletion failed")) } };
    let committed = false;
    const db = { $transaction: async (run: (tx: unknown) => Promise<unknown>) => { const result = await run(tx); committed = true; return result; } };
    const service = new EstablishmentsService(db as never, { actor: jest.fn() } as never);
    await expect(service.remove({ id: "admin" } as Actor, "school", 1)).rejects.toThrow("Database deletion failed");
    expect(tx.user.updateMany).toHaveBeenCalledTimes(1);
    expect(committed).toBe(false);
  });
});
