import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { GqlExecutionContext } from '@nestjs/graphql';
import { Loaders } from './loaders';

/** Injects the request-scoped DataLoaders from the GraphQL context. */
export const GqlLoaders = createParamDecorator(
  (_data: unknown, context: ExecutionContext): Loaders => GqlExecutionContext.create(context).getContext().loaders,
);
