import {Injectable, Logger, NestInterceptor, ExecutionContext, CallHandler} from "@nestjs/common";
import {Observable} from "rxjs";
import {AttachStatusTracker} from "@spica-server/interface-status";
import {StatusService} from "./service.js";

@Injectable()
export class StatusInterceptor implements NestInterceptor {
  constructor(private service: StatusService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const req = context.switchToHttp().getRequest();
    const res = context.switchToHttp().getResponse();

    attachStatusTrackerFactory(this.service)(req, res);

    return next.handle();
  }
}

export function attachStatusTrackerFactory(service: StatusService): AttachStatusTracker {
  const logger = new Logger("StatusTracker");
  const calculatePayloadSize = (payload: unknown) => {
    if (!payload) {
      return 0;
    }
    if (typeof payload == "string" || ArrayBuffer.isView(payload)) {
      return Buffer.byteLength(payload);
    }
    // Express hands non-string bodies to send() before serializing them
    return Buffer.byteLength(JSON.stringify(payload) ?? "");
  };

  const interceptMethod = (obj: object, methodName: string, intercept: (...args) => void) => {
    const actual = obj[methodName];
    obj[methodName] = (...args) => {
      intercept(...args);
      return actual.bind(obj)(...args);
    };
  };

  return (req, res) => {
    const reqSize = parseInt(req.get("Content-Length")) || 0;

    let resSize = 0;
    let statusSaved = false;

    const saveStatus = () => {
      if (statusSaved) {
        return;
      }
      statusSaved = true;
      service
        .record({
          request: {
            size: reqSize
          },
          response: {
            size: resSize
          }
        })
        .catch(e =>
          logger.error(
            e instanceof Error ? e.message : String(e),
            e instanceof Error ? e.stack : ""
          )
        );
    };

    interceptMethod(res, "write", payload => (resSize += calculatePayloadSize(payload)));
    interceptMethod(res, "end", payload => {
      if (typeof payload != "function") {
        resSize += calculatePayloadSize(payload);
      }
      saveStatus();
    });
    interceptMethod(res, "send", payload => {
      resSize = calculatePayloadSize(payload);
      saveStatus();
    });
  };
}
