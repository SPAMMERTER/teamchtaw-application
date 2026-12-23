import "reflect-metadata";
import { ForbiddenException, NotFoundException } from "@nestjs/common";
import { Readable } from "node:stream";
import { GroupsService } from "../src/groups/groups.service";
import type { Actor } from "../src/common/access";

describe("Directory profile image privacy", () => {
  const actor = { id: "approved-student" } as Actor;
  const image = { id: "profile-image", groupId: "group", storageKey: "private-storage-key", mimeType: "image/webp", size: 4 };
  function setup() {
    const tx = { group: { findUnique: jest.fn().mockResolvedValue({ imageMediaId: image.id, imageMedia: image }) } };
    const access = { actor: jest.fn().mockResolvedValue({ role: "USER" }), group: jest.fn() };
    const stream = Readable.from([Buffer.from("test")]);
    const storage = { open: jest.fn().mockResolvedValue(stream) };
    const service = new GroupsService({ $transaction: async (action: (tx: unknown) => unknown) => action(tx) } as never, access as never, {} as never, storage as never);
    return { tx, access, storage, stream, service };
  }
  it("streams only the currently selected profile image without granting group membership", async () => {
    const { tx, service, storage, access, stream } = setup();
    await expect(service.directoryImage(actor, "group", image.id)).resolves.toEqual({ media: image, stream });
    expect(access.actor).toHaveBeenCalledWith(tx, actor);
    expect(access.group).not.toHaveBeenCalled();
    expect(storage.open).toHaveBeenCalledTimes(1);
    expect(storage.open).toHaveBeenCalledWith(image.storageKey);
    expect(tx.group.findUnique).toHaveBeenCalledWith({ where: { id: "group" }, select: {
      imageMediaId: true, imageMedia: { select: { id: true, groupId: true, storageKey: true, mimeType: true, size: true } },
    } });
  });
  it.each([null, { imageMediaId: null, imageMedia: null },
    { imageMediaId: "changed", imageMedia: image },
    { imageMediaId: image.id, imageMedia: { ...image, groupId: "another-group" } },
    { imageMediaId: image.id, imageMedia: { ...image, id: "chat-media" } },
  ])("rejects missing, replaced, foreign or non-profile media", async group => {
    const { tx, service, storage } = setup(); tx.group.findUnique.mockResolvedValue(group);
    await expect(service.directoryImage(actor, "group", image.id)).rejects.toBeInstanceOf(NotFoundException);
    expect(storage.open).not.toHaveBeenCalled();
  });
  it("does not read metadata or storage when approval/session authorization fails", async () => {
    const { tx, service, storage, access } = setup(); access.actor.mockRejectedValue(new ForbiddenException());
    await expect(service.directoryImage(actor, "group", image.id)).rejects.toBeInstanceOf(ForbiddenException);
    expect(tx.group.findUnique).not.toHaveBeenCalled(); expect(storage.open).not.toHaveBeenCalled();
  });
  it("handles a missing stored file without leaking storage details", async () => {
    const { service, storage } = setup(); storage.open.mockRejectedValue(Error("private-storage-key"));
    await expect(service.directoryImage(actor, "group", image.id)).rejects.toThrow("Image indisponible.");
  });
});
