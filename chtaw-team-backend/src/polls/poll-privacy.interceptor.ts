import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from "@nestjs/common";
import { map } from "rxjs";
import { Actor } from "../common/access";
import { pollAudiencePayload } from "./poll-privacy";
@Injectable()
export class PollPrivacyInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler) {
    if (context.getType() !== "http") return next.handle();
    const request = context.switchToHttp().getRequest<{ user?: Actor }>();
    return next.handle().pipe(map(value => pollAudiencePayload(value, request.user)));
  }
}
