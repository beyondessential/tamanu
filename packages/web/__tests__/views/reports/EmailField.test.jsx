import { describe, expect, it } from 'vitest';

import { validateCommaSeparatedEmails } from '../../../app/views/reports/EmailField';

describe('validateCommaSeparatedEmails', () => {
  it('accepts a list of ordinary addresses', () => {
    expect(
      validateCommaSeparatedEmails('one@example.com, two@example.org; three@example.co.nz'),
    ).toBe('');
  });

  it.each(['a@x.c', 'a@localhost', 'Example <example@example.com>'])(
    'refuses %s, which the central server would refuse',
    invalidEmail => {
      const error = validateCommaSeparatedEmails(`valid@example.com, ${invalidEmail}`);

      expect(error.props).toMatchObject({
        stringId: 'report.generate.email.validation.invalid',
        replacements: { email: invalidEmail },
      });
    },
  );
});
