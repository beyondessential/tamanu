import { describe, expect, it } from 'vitest';

import {
  encounterTypeNoteMatcher,
  expandCombinedNotes,
  extractEncounterTypeHistory,
  locationNoteMatcher,
} from '../../app/components/PatientPrinting/modals/EncounterRecordModal';

const note = content => ({ content, date: '2026-01-01 10:00:00' });

describe('Encounter record system note matchers', () => {
  it('matches genuine type and location changes, bulleted or not', () => {
    const notes = [
      note('Changed encounter type from ‘Admission’ to ‘Clinic’'),
      note('• Changed encounter type from ‘Clinic’ to ‘Triage’\n• Changed location from ‘A’ to ‘B’'),
    ];
    expect(expandCombinedNotes(notes, encounterTypeNoteMatcher).map(n => n.content)).toEqual([
      'Changed encounter type from ‘Admission’ to ‘Clinic’',
      'Changed encounter type from ‘Clinic’ to ‘Triage’',
    ]);
    expect(expandCombinedNotes(notes, locationNoteMatcher).map(n => n.content)).toEqual([
      'Changed location from ‘A’ to ‘B’',
    ]);
  });

  it('ignores a change quoted inside another note', () => {
    const notes = [
      note('Cancelled pre-admission. Reason: Changed type from admission to triage'),
      note('Cancelled pre-admission. Reason: Changed location from A to B'),
    ];
    expect(expandCombinedNotes(notes, encounterTypeNoteMatcher)).toEqual([]);
    expect(expandCombinedNotes(notes, locationNoteMatcher)).toEqual([]);
  });
});

describe('Encounter record type history', () => {
  const buildHistory = content => {
    const notes = expandCombinedNotes([note(content)], encounterTypeNoteMatcher);
    return extractEncounterTypeHistory(notes, { startDate: '2026-01-01 09:00:00' }).map(
      ({ newEncounterType }) => newEncounterType,
    );
  };

  // The server writes the type with lodash capitalize, so camelCase keys lose their casing
  it('maps an admitted pre-admission back to the encounter type keys', () => {
    expect(buildHistory('Changed encounter type from ‘Preadmission’ to ‘Admission’')).toEqual([
      'preAdmission',
      'admission',
    ]);
  });

  it('maps a form response back to the encounter type key', () => {
    expect(buildHistory('Changed encounter type from ‘Surveyresponse’ to ‘Clinic’')).toEqual([
      'surveyResponse',
      'clinic',
    ]);
  });
});
