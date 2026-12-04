import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { fake } from '@tamanu/fake-data/fake';
import { IMAGING_REQUEST_STATUS_TYPES } from '@tamanu/constants';

import { createTestContext } from '../../utilities';
import { ALL_FHIR_PERMISSIONS, fakeResourcesOfFhirServiceRequest } from '../../fake/fhir';

const INTEGRATION_ROUTE = 'fhir/mat';

// spec: FSRCH
describe('Materialised FHIR - reference and chained search', () => {
  let ctx;
  let app;
  let resources;
  let facilityA;
  let facilityB;

  const searchServiceRequests = async (query, agent = app) =>
    agent.get(`/api/integration/${INTEGRATION_ROUTE}/ServiceRequest?${query}`);
  const matchedIds = response =>
    (response.body.entry ?? []).map(({ resource }) => resource.id).sort();

  async function materialiseImagingRequestAt(resources, { encounter, locationGroup }) {
    const { ImagingRequest, FhirServiceRequest } = ctx.store.models;
    const imagingRequest = await ImagingRequest.create(
      fake(ImagingRequest, {
        requestedById: resources.practitioner.id,
        encounterId: encounter.id,
        locationGroupId: locationGroup.id,
        status: IMAGING_REQUEST_STATUS_TYPES.PENDING,
        priority: 'routine',
        imagingType: 'xRay',
      }),
    );
    return FhirServiceRequest.materialiseFromUpstream(imagingRequest.id);
  }

  beforeAll(async () => {
    ctx = await createTestContext({ initFhir: true });
    app = await ctx.baseApp.asNewRole(ALL_FHIR_PERMISSIONS);

    const {
      Encounter,
      Facility,
      FhirEncounter,
      FhirOrganization,
      FhirPractitioner,
      FhirServiceRequest,
      Location,
      LocationGroup,
    } = ctx.store.models;

    resources = await fakeResourcesOfFhirServiceRequest(ctx.store.models);
    await FhirPractitioner.materialiseFromUpstream(resources.practitioner.id);

    const facilityBRecord = await Facility.create(fake(Facility));
    const locationGroupB = await LocationGroup.create(
      fake(LocationGroup, { facilityId: facilityBRecord.id }),
    );
    const locationB = await Location.create(
      fake(Location, { facilityId: facilityBRecord.id, locationGroupId: locationGroupB.id }),
    );
    const encounterB = await Encounter.create(
      fake(Encounter, {
        patientId: resources.patient.id,
        locationId: locationB.id,
        departmentId: resources.department.id,
        examinerId: resources.practitioner.id,
        encounterType: 'admission',
      }),
    );

    facilityA = {
      facility: resources.facility,
      location: resources.location,
      encounter: resources.encounter,
      locationGroup: resources.locationGroup,
    };
    facilityB = {
      facility: facilityBRecord,
      location: locationB,
      encounter: encounterB,
      locationGroup: locationGroupB,
    };

    for (const facility of [facilityA, facilityB]) {
      facility.fhirOrganization = await FhirOrganization.materialiseFromUpstream(
        facility.facility.id,
      );
      facility.fhirEncounter = await FhirEncounter.materialiseFromUpstream(facility.encounter.id);
    }
    await FhirEncounter.resolveUpstreams();

    for (const facility of [facilityA, facilityB]) {
      facility.fhirServiceRequest = await materialiseImagingRequestAt(resources, facility);
    }
    await FhirServiceRequest.resolveUpstreams();
  });
  afterAll(() => ctx.close());

  describe('reference parameters', () => {
    it('matches a Type/id value', async () => {
      const response = await searchServiceRequests(
        `encounter=Encounter/${facilityA.fhirEncounter.id}`,
      );
      expect(response).toHaveSucceeded();
      expect(matchedIds(response)).toEqual([facilityA.fhirServiceRequest.id]);
    });

    it('matches a bare id', async () => {
      const response = await searchServiceRequests(`encounter=${facilityB.fhirEncounter.id}`);
      expect(response).toHaveSucceeded();
      expect(matchedIds(response)).toEqual([facilityB.fhirServiceRequest.id]);
    });

    it('matches a bare id with a type modifier', async () => {
      const response = await searchServiceRequests(
        `encounter:Encounter=${facilityA.fhirEncounter.id}`,
      );
      expect(response).toHaveSucceeded();
      expect(matchedIds(response)).toEqual([facilityA.fhirServiceRequest.id]);
    });

    it('matches a URL by the type and id it ends with', async () => {
      const url = encodeURIComponent(
        `https://tamanu.example/api/integration/fhir/mat/Encounter/${facilityA.fhirEncounter.id}`,
      );
      const response = await searchServiceRequests(`encounter=${url}`);
      expect(response).toHaveSucceeded();
      expect(matchedIds(response)).toEqual([facilityA.fhirServiceRequest.id]);
    });

    it('matches any of comma-separated values', async () => {
      const response = await searchServiceRequests(
        `encounter=Encounter/${facilityA.fhirEncounter.id},Encounter/${facilityB.fhirEncounter.id}`,
      );
      expect(response).toHaveSucceeded();
      expect(matchedIds(response)).toEqual(
        [facilityA.fhirServiceRequest.id, facilityB.fhirServiceRequest.id].sort(),
      );
    });

    it('matches nothing for a reference to another resource', async () => {
      const response = await searchServiceRequests(`encounter=Encounter/${crypto.randomUUID()}`);
      expect(response).toHaveSucceeded();
      expect(response.body.total).toBe(0);
    });

    it('refuses a type the parameter cannot point at', async () => {
      const response = await searchServiceRequests(
        `encounter=Patient/${facilityA.fhirEncounter.id}`,
      );
      expect(response).toHaveRequestError(501);
    });

    it('refuses a type modifier the parameter cannot point at', async () => {
      const response = await searchServiceRequests(
        `encounter:Patient=${facilityA.fhirEncounter.id}`,
      );
      expect(response).toHaveRequestError(501);
    });

    it('refuses other modifiers', async () => {
      const response = await searchServiceRequests(
        `encounter:identifier=${facilityA.fhirEncounter.id}`,
      );
      expect(response).toHaveRequestError(501);
    });

    it("searches an Encounter's organisation with service-provider", async () => {
      const response = await app.get(
        `/api/integration/${INTEGRATION_ROUTE}/Encounter?service-provider=Organization/${facilityB.fhirOrganization.id}`,
      );
      expect(response).toHaveSucceeded();
      expect(matchedIds(response)).toEqual([facilityB.fhirEncounter.id]);
    });

    it('no longer accepts serviceProvider', async () => {
      const response = await app.get(
        `/api/integration/${INTEGRATION_ROUTE}/Encounter?serviceProvider=Organization/${facilityB.fhirOrganization.id}`,
      );
      expect(response).toHaveRequestError(501);
    });
  });

  describe('chained parameters', () => {
    it("finds a facility's ServiceRequests by facility code", async () => {
      const response = await searchServiceRequests(
        `encounter.service-provider.identifier=${facilityA.facility.code}`,
      );
      expect(response).toHaveSucceeded();
      expect(matchedIds(response)).toEqual([facilityA.fhirServiceRequest.id]);
    });

    it('chains into a reference parameter', async () => {
      const response = await searchServiceRequests(
        `encounter.service-provider=Organization/${facilityB.fhirOrganization.id}`,
      );
      expect(response).toHaveSucceeded();
      expect(matchedIds(response)).toEqual([facilityB.fhirServiceRequest.id]);
    });

    it('accepts a type modifier on a link', async () => {
      const response = await searchServiceRequests(
        `encounter:Encounter.service-provider:Organization.identifier=${facilityB.facility.code}`,
      );
      expect(response).toHaveSucceeded();
      expect(matchedIds(response)).toEqual([facilityB.fhirServiceRequest.id]);
    });

    it('matches any of comma-separated values', async () => {
      const response = await searchServiceRequests(
        `encounter.service-provider.identifier=${facilityA.facility.code},${facilityB.facility.code}`,
      );
      expect(response).toHaveSucceeded();
      expect(matchedIds(response)).toEqual(
        [facilityA.fhirServiceRequest.id, facilityB.fhirServiceRequest.id].sort(),
      );
    });

    it('requires every repetition to match', async () => {
      const response = await searchServiceRequests(
        `encounter.service-provider.identifier=${facilityA.facility.code}&encounter.service-provider.identifier=${facilityB.facility.code}`,
      );
      expect(response).toHaveSucceeded();
      expect(response.body.total).toBe(0);
    });

    it('combines with unchained parameters', async () => {
      const response = await searchServiceRequests(
        `encounter.service-provider.identifier=${facilityA.facility.code}&_id=${facilityB.fhirServiceRequest.id}`,
      );
      expect(response).toHaveSucceeded();
      expect(response.body.total).toBe(0);
    });

    it('refuses a parameter the linked resource does not support', async () => {
      const response = await searchServiceRequests('encounter.whatever=1');
      expect(response).toHaveRequestError(501);
      expect(response.body.issue[0].details.text).toContain('whatever');
    });

    it('refuses chaining through a parameter that is not a reference', async () => {
      const response = await searchServiceRequests('status.identifier=1');
      expect(response).toHaveRequestError(501);
    });

    it('refuses a type the link cannot point at', async () => {
      const response = await searchServiceRequests('encounter:Patient.family=Smith');
      expect(response).toHaveRequestError(501);
    });
  });

  describe("following the encounter's facility", () => {
    async function encounterAt(location) {
      const { Encounter } = ctx.store.models;
      return Encounter.create(
        fake(Encounter, {
          patientId: resources.patient.id,
          locationId: location.id,
          departmentId: resources.department.id,
          examinerId: resources.practitioner.id,
          encounterType: 'admission',
        }),
      );
    }

    it('moves a request to the facility its encounter moves to', async () => {
      const { FhirEncounter } = ctx.store.models;
      const encounter = await encounterAt(facilityA.location);
      await FhirEncounter.materialiseFromUpstream(encounter.id);
      const fhirServiceRequest = await materialiseImagingRequestAt(resources, {
        encounter,
        locationGroup: facilityA.locationGroup,
      });

      const beforeMove = await searchServiceRequests(
        `encounter.service-provider.identifier=${facilityA.facility.code}`,
      );
      expect(matchedIds(beforeMove)).toContain(fhirServiceRequest.id);

      await encounter.update({ locationId: facilityB.location.id });
      await FhirEncounter.materialiseFromUpstream(encounter.id);

      const atOldFacility = await searchServiceRequests(
        `encounter.service-provider.identifier=${facilityA.facility.code}`,
      );
      const atNewFacility = await searchServiceRequests(
        `encounter.service-provider.identifier=${facilityB.facility.code}`,
      );
      expect(matchedIds(atOldFacility)).not.toContain(fhirServiceRequest.id);
      expect(matchedIds(atNewFacility)).toContain(fhirServiceRequest.id);
    });

    it('does not match through a reference that has not resolved', async () => {
      const { Facility, FhirEncounter, Location, LocationGroup } = ctx.store.models;
      // the facility's Organization is never materialised, so its encounter's
      // service provider stays unresolved
      const facility = await Facility.create(fake(Facility));
      const locationGroup = await LocationGroup.create(
        fake(LocationGroup, { facilityId: facility.id }),
      );
      const location = await Location.create(
        fake(Location, { facilityId: facility.id, locationGroupId: locationGroup.id }),
      );
      const encounter = await encounterAt(location);
      const fhirEncounter = await FhirEncounter.materialiseFromUpstream(encounter.id);
      expect(fhirEncounter.resolved).toBe(false);
      await materialiseImagingRequestAt(resources, { encounter, locationGroup });

      const response = await searchServiceRequests(
        `encounter.service-provider.identifier=${facility.code}`,
      );
      expect(response).toHaveSucceeded();
      expect(response.body.total).toBe(0);
    });
  });

  describe('permissions on a chain', () => {
    const SERVICE_REQUEST_READ = [['read', 'FhirImagingServiceRequest']];

    it('refuses a chain through a resource type the client cannot read', async () => {
      const agent = await ctx.baseApp.asNewRole(SERVICE_REQUEST_READ);
      const response = await searchServiceRequests(
        `encounter.service-provider.identifier=${facilityA.facility.code}`,
        agent,
      );
      expect(response).toBeForbidden();
      expect(response.body.issue[0].details.text).toContain('Encounter');
    });

    it('refuses a chain whose later link the client cannot read', async () => {
      const agent = await ctx.baseApp.asNewRole([
        ...SERVICE_REQUEST_READ,
        ['read', 'FhirEncounter'],
      ]);
      const response = await searchServiceRequests(
        `encounter.service-provider.identifier=${facilityA.facility.code}`,
        agent,
      );
      expect(response).toBeForbidden();
      expect(response.body.issue[0].details.text).toContain('Organization');
    });

    it('allows a chain when the client can read every resource type in it', async () => {
      const agent = await ctx.baseApp.asNewRole([
        ...SERVICE_REQUEST_READ,
        ['read', 'FhirEncounter'],
        ['read', 'FhirOrganization'],
      ]);
      const response = await searchServiceRequests(
        `encounter.service-provider.identifier=${facilityA.facility.code}`,
        agent,
      );
      expect(response).toHaveSucceeded();
      expect(matchedIds(response)).toEqual([facilityA.fhirServiceRequest.id]);
    });
  });
});
