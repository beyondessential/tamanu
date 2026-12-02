import express from 'express';
import asyncHandler from 'express-async-handler';
import { omit, set } from 'es-toolkit/compat';
import { log } from '@tamanu/shared/services/logging';
import { getOptionalSettingSecret } from '@tamanu/shared/utils/crypto';

import { buildErrorHandler } from '../../middleware/errorHandler';
import { requireClientHeaders } from '../../middleware/requireClientHeaders';
import { VRSRemote } from './VRSRemote';
import { VRSActionHandler } from './VRSActionHandler';

const vrsErrorHandler = buildErrorHandler(error => ({
  response: false,
  error: {
    message: error.message,
    ...error,
  },
}));

// Built per boot (rather than at import time) so the header requirement can come from settings.
export const routes = async ctx => {
  const router = express.Router();

  if ((await ctx.settings.get('integrations.fijiVrs')).requireClientHeaders) {
    router.use(requireClientHeaders);
  }

  router.post(
    '/hooks/patientCreated',
    asyncHandler(async (req, res) => {
      const { body, ctx: requestCtx } = req;
      await requestCtx.integrations.fijiVrs.actionHandler.applyAction(body);
      res.send({ response: true });
    }),
  );

  router.use(vrsErrorHandler);
  return router;
};

const getPassword = async settings => {
  try {
    return await getOptionalSettingSecret(settings, 'integrations.fijiVrs.password');
  } catch (error) {
    // An unreadable password fails VRS token requests; it must not stop the server booting.
    log.error('fijiVrs: failed to read password', { error: error.message });
    return undefined;
  }
};

export const initAppContext = async ctx => {
  const vrsConfig = {
    ...omit(await ctx.settings.get('integrations.fijiVrs'), ['password']),
    password: await getPassword(ctx.settings),
  };
  const remote = new VRSRemote(ctx.store, vrsConfig);
  const actionHandler = new VRSActionHandler(ctx.store, remote, vrsConfig);
  set(ctx, 'integrations.fijiVrs.remote', remote); // added to context to help make testing easier
  set(ctx, 'integrations.fijiVrs.actionHandler', actionHandler);
};
