import { AsyncLocalStorage } from "node:async_hooks";
import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from "@nestjs/common";
import { Observable } from "rxjs";
import { visibilityModels } from "./visibility-models";
export const ordinaryVisibility = new AsyncLocalStorage<boolean>();
const models = new Map(visibilityModels.map(model => [model.name, model]));
export function visibilityWhere(model: string): Record<string, unknown> | undefined {
  const predicates: Record<string, unknown>[] = [];
  if (model === "Message") predicates.push({ moderatedAt: null });
  if (model === "Media") predicates.push({ OR: [{ message: null }, { message: { moderatedAt: null } }] });
  return predicates.length ? { AND: predicates } : undefined;
}
export function visibleArgs(model: string, args: Record<string, unknown>, constrain = true) {
  args = { ...args, ...(args.include ? { include: { ...args.include as object } } : {}), ...(args.select ? { select: { ...args.select as object } } : {}) };
  const where = visibilityWhere(model);
  if (where && constrain) {
    const previous = args.where as { AND?: unknown } | undefined;
    const and = previous?.AND;
    args.where = { ...previous, AND: [...(Array.isArray(and) ? and : and ? [and] : []), where] };
  }
  for (const key of ["include", "select"]) {
    const selected = args[key] as Record<string, unknown> | undefined;
    if (!selected) continue;
    if (selected._count) {
      const relationFields = models.get(model)?.fields.filter(field => field.kind === "object" && field.isList) ?? [];
      const originalCount = selected._count as { select?: Record<string, unknown> };
      const count = selected._count === true ? { select: Object.fromEntries(relationFields.map(field => [field.name, true])) } : { ...originalCount, select: { ...originalCount.select } };
      for (const field of relationFields) if (count.select?.[field.name]) {
        const constraint = visibilityWhere(field.type);
        if (constraint) {
          const original = count.select[field.name] as { where?: Record<string, unknown> } | boolean;
          count.select[field.name] = { where: { AND: [typeof original === "object" ? original.where ?? {} : {}, constraint] } };
        }
      }
      selected._count = count;
    }
    for (const field of models.get(model)?.fields ?? []) {
      if (field.kind !== "object" || !selected[field.name]) continue;
      {
        const nested = selected[field.name] === true ? {} : selected[field.name] as Record<string, unknown>;
        selected[field.name] = visibleArgs(field.type, nested, field.isList);
      }
    }
  }
  return args;
}
@Injectable()
export class VisibilityInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler) {
    const request = context.switchToHttp().getRequest<{ originalUrl?: string }>();
    const pathname = (request.originalUrl ?? "").split("?")[0] ?? "";
    const ordinary = !/^(?:\/api\/v1)?\/auth(?:\/|$)/.test(pathname) && !/^(?:\/api\/v1)?\/users\/me$/.test(pathname);
    return new Observable(subscriber => ordinaryVisibility.run(ordinary, () => next.handle().subscribe(subscriber)));
  }
}
