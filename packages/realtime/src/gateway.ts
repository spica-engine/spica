import {fromEvent, of} from "rxjs";
import {catchError, concatMap, takeUntil} from "rxjs/operators";
import {Realtime} from "@spica-server/interface-realtime";
import {ResourceFilterFunction, IGuardService} from "@spica-server/interface-passport-guard";

export function getConnectionHandlers(
  guardService: IGuardService,
  getCollectionName: (client: any, req: any) => Promise<string>,
  getFindOptions: (client: any, req: any) => Promise<any>,
  buildErrorMessage: (error: any) => any,
  realtime: Realtime,
  resourceFilter?: (
    ctx: Parameters<ResourceFilterFunction>[1]
  ) => ReturnType<ResourceFilterFunction>,
  authAction?: string,
  documentTransformFactories?: ((
    client: any,
    req: any
  ) => Promise<((data: any) => any) | undefined> | ((data: any) => any) | undefined)[]
) {
  const subscriptions = new WeakMap<object, {collection: string; options: any}>();

  async function handleConnection(client: any, req: any) {
    try {
      await subscribe(client, req);
    } catch (error) {
      closeGracefully(client, error);
    }
  }

  async function subscribe(client: any, req: any) {
    req.headers.authorization = req.headers.authorization || req.query.get("Authorization");

    await guardService.checkAuthentication({
      request: req,
      response: client
    });

    if (authAction) {
      await guardService.checkAuthorization({
        request: req,
        response: client,
        actions: authAction,
        options: {resourceFilter: !!resourceFilter}
      });

      if (resourceFilter) {
        req.resourceFilter = resourceFilter({
          switchToHttp: () => ({
            getRequest: () => req
          })
        } as any);
      }
    }

    const collection = await getCollectionName(client, req);
    const options = await getFindOptions(client, req);

    if (!options || !collection) {
      return;
    }

    const documentTransforms = documentTransformFactories
      ? await Promise.all(
          documentTransformFactories.map(factory => Promise.resolve(factory(client, req)))
        )
      : [];

    // "close" has already fired for a client that left in the meantime, so nothing would release a subscription.
    if (client.readyState === client.CLOSING || client.readyState === client.CLOSED) {
      return;
    }

    const stream = realtime.find(collection, options).pipe(
      concatMap(async data => {
        if (data === null) return data;
        let document = data.document;
        for (const transform of documentTransforms) {
          if (transform) {
            document = await transform(document);
          }
        }
        data.document = document;
        return data;
      }),
      catchError(error => {
        closeGracefully(client, error);
        return of(null);
      })
    );

    subscriptions.set(client, {collection, options});

    stream.pipe(takeUntil(fromEvent(client, "close"))).subscribe(data => {
      if (data !== null) {
        client.send(JSON.stringify(data));
      }
    });
  }

  async function handleDisconnect(client: any) {
    const subscription = subscriptions.get(client);
    if (!subscription) {
      return;
    }
    subscriptions.delete(client);

    try {
      const {collection, options} = subscription;
      if (realtime.doesEmitterExist(collection, options)) {
        realtime.removeEmitter(collection, options);
      }
    } catch (error) {
      console.error(`Failed to release a realtime subscription: ${error.message}`);
    }
  }

  function closeGracefully(client: any, error: Error) {
    const errMsg = buildErrorMessage(error);
    client.send(JSON.stringify(errMsg));
    client.close(1003);
    return;
  }

  return {
    handleConnection,
    handleDisconnect
  };
}
