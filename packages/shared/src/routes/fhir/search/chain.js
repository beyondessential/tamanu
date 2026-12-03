import { FHIR_INTERACTIONS, FHIR_SEARCH_PARAMETERS } from '@tamanu/constants';

import { normaliseParameters, Unsupported } from '../../../utils/fhir';
import { resourcesThatCanDo } from '../../../utils/fhir/resources';
import { assertCanReadFhirResource } from '../fhirPermissions';

// spec: FSRCH#chained-search

export function isChainedParameterName(name) {
  return name.includes('.');
}

function splitModifier(segment) {
  const [param, modifier] = segment.split(':', 2);
  return { param, modifier };
}

function targetTypeOfLink(def, param, typeModifier, Resource) {
  const referenceTypes = def.referenceTypes ?? [];
  if (typeModifier) {
    if (!referenceTypes.includes(typeModifier)) {
      throw new Unsupported(
        `parameter ${param} on ${Resource.fhirName} cannot reference ${typeModifier}`,
      );
    }
    return typeModifier;
  }

  if (referenceTypes.length !== 1) {
    throw new Unsupported(
      `parameter ${param} on ${Resource.fhirName} can reference more than one type, so a chain through it must name the type, as in ${param}:${referenceTypes[0]}`,
    );
  }
  return referenceTypes[0];
}

/**
 * Resolve a chained parameter name, such as `encounter.service-provider.identifier`,
 * into the reference links it passes through and the parameter it ends on.
 *
 * Throws Unsupported for a link that cannot be chained, and a forbidden error
 * when the client cannot read a resource type the chain passes through.
 *
 * @returns {{ links: { def, Resource, Target }[], def, Resource, modifier }}
 */
export async function resolveChain(name, { FhirResource, parameters, models, ability, settings }) {
  const segments = name.split('.');
  const lastSegment = segments.pop();
  const searchableResources = resourcesThatCanDo(models, FHIR_INTERACTIONS.TYPE.SEARCH);

  const links = [];
  let Resource = FhirResource;
  let resourceParameters = parameters;
  for (const segment of segments) {
    const { param, modifier: typeModifier } = splitModifier(segment);
    const def = resourceParameters.get(param);
    if (!def || def.type !== FHIR_SEARCH_PARAMETERS.REFERENCE) {
      throw new Unsupported(
        `parameter ${param} on ${Resource.fhirName} is not a reference and cannot be chained`,
      );
    }

    const targetType = targetTypeOfLink(def, param, typeModifier, Resource);
    const Target = searchableResources.find(({ fhirName }) => fhirName === targetType);
    if (!Target) {
      throw new Unsupported(`chaining into ${targetType} is not supported`);
    }

    assertCanReadFhirResource(ability, Target);

    links.push({ def, Resource, Target });
    Resource = Target;
    resourceParameters = await normaliseParameters(Target, settings);
  }

  const { param, modifier } = splitModifier(lastSegment);
  const def = resourceParameters.get(param);
  if (!def || def.path.length === 0) {
    throw new Unsupported(`parameter is not supported: ${param} on ${Resource.fhirName}`);
  }

  return { links, def, Resource, modifier };
}
