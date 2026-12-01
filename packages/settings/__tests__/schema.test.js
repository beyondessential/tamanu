import { describe, expect, it } from 'vitest';
import {
  validateSettings,
  globalDefaults,
  centralDefaults,
  facilityDefaults,
  getKeysByFlag,
  globalSettings,
  facilitySettings,
  centralSettings,
} from '../src';
import { extractDefaults } from '../src/schema/utils';
import * as yup from 'yup';
import { fail } from 'assert';
import { INVOICE_PRINT_LAYOUTS, VACCINE_STATUS } from '@tamanu/constants';

describe('Schemas', () => {
  describe('Extracting settings from schema', () => {
    it('Should extract settings from a schema', () => {
      const schema = {
        properties: {
          a: {
            properties: {
              b: {
                name: 'Setting a.b',
                description: '_',
                type: yup.boolean().required(),
                defaultValue: false,
              },
            },
          },
          c: {
            name: 'Setting c',
            type: yup.string().required(),
            defaultValue: 'c',
          },
          d: {
            properties: {
              e: {
                properties: {
                  f: {
                    name: 'Setting d.e.f',
                    type: yup
                      .array()
                      .of(
                        yup.object({
                          threshold: yup.number().required(),
                          status: yup.string().required(),
                        }),
                      )
                      .required(),
                    defaultValue: [
                      {
                        threshold: 28,
                        status: 'scheduled',
                      },
                      {
                        threshold: 7,
                        status: 'upcoming',
                      },
                    ],
                  },
                },
              },
            },
          },
        },
      };

      const expectedSettings = {
        a: {
          b: false,
        },
        c: 'c',
        d: {
          e: {
            f: [
              {
                threshold: 28,
                status: 'scheduled',
              },
              {
                threshold: 7,
                status: 'upcoming',
              },
            ],
          },
        },
      };
      expect(extractDefaults(schema)).toEqual(expectedSettings);
    });
  });

  describe('Global settings', () => {
    it('Should validate valid settings', async () => {
      const validSettings = {
        customisations: {
          componentVersions: {},
        },
        fhir: {
          worker: {
            heartbeat: '1 minute',
            assumeDroppedAfter: '10 minutes',
            concurrency: 10,
            resourceMaterialisationEnabled: {
              Patient: true,
              Encounter: false,
              Immunization: false,
              MediciReport: false,
              Organization: false,
              Practitioner: false,
              ServiceRequest: false,
              Specimen: false,
              MedicationRequest: false,
              DiagnosticReport: false,
            },
          },
          parameters: {
            _count: {
              default: 100,
              max: 1000,
            },
          },
          extensions: {
            Patient: {
              newZealandEthnicity: false,
            },
          },
        },
        integrations: {
          imaging: {
            enabled: false,
          },
        },
        upcomingVaccinations: {
          ageLimit: 15,
          thresholds: [
            {
              threshold: 28,
              status: VACCINE_STATUS.SCHEDULED,
            },
            {
              threshold: 7,
              status: VACCINE_STATUS.UPCOMING,
            },
            {
              threshold: -7,
              status: VACCINE_STATUS.DUE,
            },
            {
              threshold: -55,
              status: VACCINE_STATUS.OVERDUE,
            },
            {
              threshold: '-Infinity',
              status: VACCINE_STATUS.MISSED,
            },
          ],
        },
        features: {
          labRequest: {
            mandateSpecimenType: false,
          },
        },
      };

      await expect(
        validateSettings({ settings: validSettings, scope: 'global' }),
      ).resolves.not.toThrow();
    });

    it('Should throw error for invalid settings', async () => {
      const invalidSettings = {
        integrations: {
          imaging: {
            enabled: false,
          },
        },
        features: {
          labRequest: {
            mandateSpecimenType: 'a',
          },
        },
      };

      await expect(
        validateSettings({ settings: invalidSettings, scope: 'global' }),
      ).rejects.toThrow(yup.ValidationError);
    });

    // Temporarily skip test for feature testing
    it.skip('Should warn for unknown fields', async () => {
      const unknownSettings = {
        integrations: {
          imaging: {
            enabled: false,
          },
        },
        features: {
          labRequest: {
            mandateSpecimenType: false,
          },
        },
        a: {
          b: {
            c: true,
          },
        },
        d: 'value',
      };

      try {
        await validateSettings({ settings: unknownSettings, scope: 'global' });
        fail('Expected validation to throw an error');
      } catch (error) {
        expect(error).toBeInstanceOf(yup.ValidationError);

        if (error instanceof yup.ValidationError) {
          const errorTypes = error.inner.map(err => err.type);
          expect(errorTypes.length).toBe(1);
          expect(errorTypes).toContain('noUnknown');
        }
      }
    });

    it('Should validate itself', async () => {
      await expect(
        validateSettings({ settings: globalDefaults, scope: 'global' }),
      ).resolves.not.toThrow();
    });

    // Object-typed settings must reach their schema whole (flattening stops at
    // setting keys), so entry-level rules like imagingTypes' actually run.
    it('Should validate object settings as a whole', async () => {
      await expect(
        validateSettings({ settings: { imagingTypes: {} }, scope: 'global' }),
      ).resolves.not.toThrow();
      await expect(
        validateSettings({
          settings: { imagingTypes: { xRay: { label: 'X-Ray' } } },
          scope: 'global',
        }),
      ).resolves.not.toThrow();
      await expect(
        validateSettings({
          settings: { imagingTypes: { xRay: { label: '' } } },
          scope: 'global',
        }),
      ).rejects.toThrow('each imagingTypes entry must have a non-empty label');
      await expect(
        validateSettings({
          settings: { imagingTypes: { notAnImagingType: { label: 'Nope' } } },
          scope: 'global',
        }),
      ).rejects.toThrow('imagingTypes keys must be IMAGING_TYPES constants');
    });
  });

  describe('Vaccinations settings category', () => {
    const upcomingVaccinationsSchema = globalSettings.properties.upcomingVaccinations;

    it('Is named "Vaccinations" (renamed from "Upcoming vaccinations")', () => {
      expect(upcomingVaccinationsSchema.name).toBe('Vaccinations');
    });

    it('Still exposes the pre-existing threshold and age limit settings', () => {
      expect(upcomingVaccinationsSchema.properties.ageLimit).toBeDefined();
      expect(upcomingVaccinationsSchema.properties.thresholds).toBeDefined();
    });

    it('Defines a "Display birth certificate number" flag, disabled by default', () => {
      const { displayBirthCertificateNumber } = upcomingVaccinationsSchema.properties;
      expect(displayBirthCertificateNumber.name).toBe('Display birth certificate number');
      expect(displayBirthCertificateNumber.defaultValue).toBe(false);
    });

    it('Defaults displayBirthCertificateNumber to false in the extracted global defaults', () => {
      expect(globalDefaults.upcomingVaccinations.displayBirthCertificateNumber).toBe(false);
    });

    it('Validates displayBirthCertificateNumber as a boolean', async () => {
      await expect(
        validateSettings({
          settings: { upcomingVaccinations: { displayBirthCertificateNumber: true } },
          scope: 'global',
        }),
      ).resolves.not.toThrow();

      await expect(
        validateSettings({
          settings: { upcomingVaccinations: { displayBirthCertificateNumber: 'not-a-boolean' } },
          scope: 'global',
        }),
      ).rejects.toThrow(yup.ValidationError);
    });
  });

  describe('Central settings', () => {
    it('Should validate valid settings', () => {
      // No current validation for central settings
    });

    it('Should validate itself', async () => {
      await expect(
        validateSettings({ settings: centralDefaults, scope: 'central' }),
      ).resolves.not.toThrow();
    });
  });

  describe('Fiji VRS host', () => {
    const validateHost = host =>
      validateSettings({ settings: { integrations: { fijiVrs: { host } } }, scope: 'central' });

    it.each([
      'http://vrs.example:8786',
      'http://vrs.example:8786/',
      'https://vrs.example/api',
      'http://localhost:8080',
      '',
    ])('accepts %j', async host => {
      await expect(validateHost(host)).resolves.not.toThrow();
    });

    it.each(['ftp://vrs.example', 'file:///etc/hosts', 'vrs.example:8786', 'not a url'])(
      'rejects %j',
      async host => {
        await expect(validateHost(host)).rejects.toThrow();
      },
    );
  });

  describe('Fiji VRS username', () => {
    it.each([null, '', 'vrs-user'])('accepts %j', async username => {
      await expect(
        validateSettings({
          settings: { integrations: { fijiVrs: { username } } },
          scope: 'central',
        }),
      ).resolves.not.toThrow();
    });
  });

  describe('Facility settings', () => {
    it('Should validate valid settings', async () => {
      const validSettings = {
        vaccinations: {},
      };

      await expect(
        validateSettings({ settings: validSettings, scope: 'facility' }),
      ).resolves.not.toThrow();
    });

    it('Should throw error for invalid settings', async () => {
      const invalidSettings = {
        templates: {
          letterhead: {},
        },
        sync: {
          syncAllLabRequests: 'a',
        },
      };

      await expect(
        validateSettings({ settings: invalidSettings, scope: 'facility' }),
      ).rejects.toThrow(yup.ValidationError);
    });

    // Temporarily skip test for feature testing
    it.skip('Should warn for unknown fields', async () => {
      const unknownSettings = {
        vaccinations: {},
        a: {
          b: {
            c: 'c',
          },
        },
        unknownField: 'value',
      };

      try {
        await validateSettings({ settings: unknownSettings, scope: 'facility' });
        fail('Expected validation to throw an error');
      } catch (error) {
        expect(error).toBeInstanceOf(yup.ValidationError);

        if (error instanceof yup.ValidationError) {
          const errorTypes = error.inner.map(err => err.type);
          expect(errorTypes.length).toBe(1);
          expect(errorTypes).toContain('noUnknown');
        }
      }
    });

    it('Should validate itself', async () => {
      await expect(
        validateSettings({ settings: facilityDefaults, scope: 'facility' }),
      ).resolves.not.toThrow();
    });

    describe('Kiosk forms', () => {
      const kioskForms = value =>
        validateSettings({
          settings: { kiosk: { forms: value } },
          scope: 'facility',
        });

      it('accepts appointment types and booking types', async () => {
        await expect(
          kioskForms([
            { appointmentTypeId: 'appointmentType-a', surveyIds: ['survey-a'] },
            { bookingTypeId: 'bookingType-b', surveyIds: [] },
          ]),
        ).resolves.not.toThrow();
      });

      it('rejects an entry with neither or both types', async () => {
        await expect(kioskForms([{ surveyIds: [] }])).rejects.toThrow(yup.ValidationError);
        await expect(
          kioskForms([
            {
              appointmentTypeId: 'appointmentType-a',
              bookingTypeId: 'bookingType-b',
              surveyIds: [],
            },
          ]),
        ).rejects.toThrow(yup.ValidationError);
      });
    });

    // The task list time frames are handed to date-fns as an hour count, which truncates
    // toward zero: a floor of 0.5 becomes 0 and puts the cut-off on the current instant,
    // hiding every overdue task. Whole hours only.
    describe('Sync timeout', () => {
      const timeout = value =>
        validateSettings({ settings: { sync: { timeout: value } }, scope: 'facility' });

      it('accepts a second or more', async () => {
        await expect(timeout(1000)).resolves.not.toThrow();
        await expect(timeout(30000)).resolves.not.toThrow();
      });

      it('rejects anything under a second', async () => {
        await expect(timeout(1)).rejects.toThrow(yup.ValidationError);
        await expect(timeout(999)).rejects.toThrow(yup.ValidationError);
      });
    });

    describe('Tasking time frames', () => {
      const tasking = settings =>
        validateSettings({ settings: { tasking: settings }, scope: 'facility' });

      const KEYS = [
        'upcomingTasksTimeFrame',
        'dashboardOverdueTasksTimeFrame',
        'encounterOverdueTasksTimeFrame',
      ];

      it.each(KEYS)('%s accepts a positive whole number of hours', async key => {
        await expect(tasking({ [key]: 48 })).resolves.not.toThrow();
      });

      it.each(KEYS)('%s rejects a fractional number of hours', async key => {
        await expect(tasking({ [key]: 0.5 })).rejects.toThrow(yup.ValidationError);
      });

      it.each(KEYS)('%s rejects zero and negatives', async key => {
        await expect(tasking({ [key]: 0 })).rejects.toThrow(yup.ValidationError);
        await expect(tasking({ [key]: -8 })).rejects.toThrow(yup.ValidationError);
      });

      it.each(['dashboardOverdueTasksTimeFrame', 'encounterOverdueTasksTimeFrame'])(
        '%s accepts null, meaning no floor',
        async key => {
          await expect(tasking({ [key]: null })).resolves.not.toThrow();
        },
      );

      it('upcomingTasksTimeFrame is not nullable: the ceiling always applies', async () => {
        await expect(tasking({ upcomingTasksTimeFrame: null })).rejects.toThrow(
          yup.ValidationError,
        );
      });
    });

    describe('Invoice print layout', () => {
      const printLayout = value =>
        validateSettings({ settings: { invoicing: { printLayout: value } }, scope: 'facility' });

      it('defaults to A4', () => {
        expect(facilityDefaults.invoicing.printLayout).toBe(INVOICE_PRINT_LAYOUTS.A4);
      });

      it.each(Object.values(INVOICE_PRINT_LAYOUTS))('accepts %s', async value => {
        await expect(printLayout(value)).resolves.not.toThrow();
      });

      it('rejects any other layout', async () => {
        await expect(printLayout('letter')).rejects.toThrow(yup.ValidationError);
      });

      it('is sent to the web', () => {
        expect(getKeysByFlag('exposedToWeb', [facilitySettings])).toContain(
          'invoicing.printLayout',
        );
      });
    });
  });

  describe('Edge cases', () => {
    it('Should prevent null values for non-nullable fields', async () => {
      const schema = {
        properties: {
          a: {
            type: yup.string().required(),
            defaultValue: 'a',
          },
        },
      };

      const settings = {
        a: null,
      };

      await expect(validateSettings({ settings, schema })).rejects.toThrow(yup.ValidationError);
    });
  });

  it('Should work with simple arrays', async () => {
    const schema = {
      properties: {
        a: {
          type: yup.array().of(yup.string()),
          defaultValue: ['a'],
        },
      },
    };

    const settings = {
      a: ['b', 'c'],
    };

    await expect(validateSettings({ settings, schema })).resolves.not.toThrow();
  });

  it('Should work with arrays of objects', async () => {
    const schema = {
      properties: {
        a: {
          type: yup.array().of(
            yup.object().shape({
              b: yup.string().required(),
            }),
          ),
          defaultValue: [{ b: 'a' }],
        },
      },
    };

    const settings = {
      a: [{ b: 'c' }, { b: 'd' }],
    };

    await expect(validateSettings({ settings, schema })).resolves.not.toThrow();
  });
});

describe('Exposed keys', () => {
  describe('exposedToWeb', () => {
    const keys = getKeysByFlag('exposedToWeb');

    it('should include expected top-level keys', () => {
      const expected = [
        'audit',
        'ageDisplayFormat',
        'appointments',
        'customisations',
        'features',
        'fields',
        'fileChooserMbSizeLimit',
        'fsmCrvsCertificates',
        'imagingCancellationReasons',
        'imagingPriorities',
        'invoice',
        'labsCancellationReasons',
        'layouts',
        'locationAssignments',
        'medications',
        'printMeasures',
        'templates',
        'triageCategories',
        'upcomingVaccinations',
        'vitalEditReasons',
      ];
      for (const key of expected) {
        expect(keys).toContain(key);
      }
    });

    it('should include facility keys', () => {
      expect(keys).toContain('patientDisplayIdPattern');
      expect(keys).toContain('sync.urgentIntervalInSeconds');
      expect(keys).not.toContain('sync.dynamicLimiter');
      expect(keys).toContain('vaccinations');
    });

    it('should expose only the two web-facing facility sync keys', () => {
      const syncKeys = getKeysByFlag('exposedToWeb', [facilitySettings]).filter(
        key => key === 'sync' || key.startsWith('sync.'),
      );
      expect(syncKeys).toEqual(['sync.syncAllLabRequests', 'sync.urgentIntervalInSeconds']);
    });

    it('should include central keys', () => {
      expect(keys).toContain('mobileSync');
    });

    it('should scope keys to schemas used by facility settings', () => {
      const scopedKeys = getKeysByFlag('exposedToWeb', [facilitySettings, globalSettings]);
      expect(scopedKeys).toContain('patientDisplayIdPattern');
      expect(scopedKeys).toContain('features');
      expect(scopedKeys).not.toContain('mobileSync');
    });

    it('should scope keys to schemas used by central settings', () => {
      const scopedKeys = getKeysByFlag('exposedToWeb', [centralSettings, globalSettings]);
      expect(scopedKeys).toContain('mobileSync');
      expect(scopedKeys).toContain('features');
      expect(scopedKeys).not.toContain('patientDisplayIdPattern');
    });

    it('should include nested paths', () => {
      expect(keys).toContain('security.mobile');
    });

    it('should not expose sensitive settings', () => {
      expect(keys).not.toContain('auth');
      expect(keys).not.toContain('fhir');
      expect(keys).not.toContain('integrations');
      expect(keys).not.toContain('security');
      expect(keys).not.toContain('security.loginAttempts');
    });
  });

  describe('exposedToPatientPortal', () => {
    const keys = getKeysByFlag('exposedToPatientPortal');

    it('should include expected keys', () => {
      expect(keys).toContain('features');
      expect(keys).toContain('fileChooserMbSizeLimit');
    });

    it('should not expose sensitive settings', () => {
      expect(keys).not.toContain('auth');
      expect(keys).not.toContain('fhir');
      expect(keys).not.toContain('security');
      expect(keys).not.toContain('sync');
      expect(keys).not.toContain('integrations');
    });
  });

  describe('Medication administration-time arrays', () => {
    const dailySchema =
      globalSettings.properties.medications.properties.defaultAdministrationTimes.properties.Daily
        .type;
    const fourTimesSchema =
      globalSettings.properties.medications.properties.defaultAdministrationTimes.properties[
        'Four times daily'
      ].type;

    // the settings editor reads the required count from describe().tests to pin
    // the list of time inputs, so the count must be a built-in `.length()`
    it('expose the required number of windows as a discoverable length constraint', () => {
      const lengthOf = schema =>
        schema.describe().tests.find(test => test.name === 'length')?.params?.length;
      expect(lengthOf(dailySchema)).toBe(1);
      expect(lengthOf(fourTimesSchema)).toBe(4);
    });

    it('still reject the wrong number of windows, duplicates and bad formats', () => {
      expect(() => fourTimesSchema.validateSync(['08:00', '12:00'])).toThrow(
        /number of 4 administration windows/,
      );
      expect(() => fourTimesSchema.validateSync(['08:00', '09:00', '10:00', '11:00'])).toThrow(
        /Duplicate 2-hour time blocks/,
      );
      expect(() => dailySchema.validateSync(['25:00'])).toThrow(/Invalid time format/);
      expect(dailySchema.validateSync(['08:00'])).toEqual(['08:00']);
    });
  });
});
