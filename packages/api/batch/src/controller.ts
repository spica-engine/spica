import {BadRequestException, Controller, Body, Post, Inject, Req, UseGuards} from "@nestjs/common";
import {Schema} from "@spica-server/core-schema";
import {AuthGuard} from "@spica-server/passport-guard";
import {
  BATCH_HEADER,
  getBaseUrl,
  getSubRequestHeaders,
  handleResponse,
  splitIntoChunks
} from "./utilities.js";
import {
  BatchRequest,
  BATCH_OPTIONS,
  BatchOptions,
  HTTP_SERVICE,
  HTTPService,
  Response
} from "@spica-server/interface-batch";

@Controller("batch")
export class BatchController {
  constructor(
    @Inject(HTTP_SERVICE) private httpService: HTTPService,
    @Inject(BATCH_OPTIONS) private options: BatchOptions
  ) {}

  @Post()
  @UseGuards(AuthGuard())
  async insert(
    @Body(Schema.validate("http://spica.internal/batch")) batch: BatchRequest<any>,
    @Req() req
  ) {
    if (req.headers[BATCH_HEADER]) {
      throw new BadRequestException("Batch requests can't be nested.");
    }

    this.httpService.baseURL = getBaseUrl(req, this.options);
    const requestChunks = splitIntoChunks(batch.requests, batch.concurrency);

    const responses: Response[] = [];
    for (let requestChunk of requestChunks) {
      const responseHandler = (request, response) =>
        responses.push(handleResponse(request, response));

      await Promise.all(
        requestChunk.map(r =>
          this.httpService
            .request(r.url, r.method, undefined, getSubRequestHeaders(req, r.headers), r.body)
            .then(rr => responseHandler(r, rr))
            .catch(e => responseHandler(r, e))
        )
      );
    }

    return {responses};
  }
}
