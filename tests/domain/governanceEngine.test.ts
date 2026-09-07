import { evaluateDecision, evaluateProtocolApproval } from '../../domain/governance/governanceEngine';

describe('governanceEngine', () => {
  describe('evaluateDecision', () => {
    it('matches the spec example: strategy amendment requires 4/6 approval', () => {
      const votes = [
        { membershipId: '1', vote: 'YES' as const },
        { membershipId: '2', vote: 'YES' as const },
        { membershipId: '3', vote: 'YES' as const },
        { membershipId: '4', vote: 'YES' as const },
        { membershipId: '5', vote: 'NO' as const },
        { membershipId: '6', vote: 'ABSTAIN' as const },
      ];
      const outcome = evaluateDecision(votes, 6, 4 / 6);
      expect(outcome.status).toBe('APPROVED');
      expect(outcome.yesCount).toBe(4);
    });

    it('does not approve when yes votes fall short of the threshold, even with few no votes', () => {
      const votes = [
        { membershipId: '1', vote: 'YES' as const },
        { membershipId: '2', vote: 'YES' as const },
        { membershipId: '3', vote: 'YES' as const },
      ];
      const outcome = evaluateDecision(votes, 6, 4 / 6);
      expect(outcome.status).toBe('OPEN');
    });

    it('requires unanimous approval for a new member (6/6)', () => {
      const votes = Array.from({ length: 5 }, (_, i) => ({ membershipId: `${i}`, vote: 'YES' as const }));
      const outcome = evaluateDecision(votes, 6, 6 / 6);
      expect(outcome.status).toBe('OPEN');

      votes.push({ membershipId: '5', vote: 'YES' as const });
      const outcome2 = evaluateDecision(votes, 6, 6 / 6);
      expect(outcome2.status).toBe('APPROVED');
    });

    it('does not count abstentions toward approval', () => {
      const votes = [
        { membershipId: '1', vote: 'YES' as const },
        { membershipId: '2', vote: 'ABSTAIN' as const },
        { membershipId: '3', vote: 'ABSTAIN' as const },
      ];
      const outcome = evaluateDecision(votes, 3, 2 / 3);
      expect(outcome.status).toBe('OPEN');
    });
  });

  describe('evaluateProtocolApproval', () => {
    it('matches the spec example: Protocol v1.2 approved 6/6', () => {
      const approvals = Array.from({ length: 6 }, (_, i) => ({ membershipId: `${i}`, approved: true }));
      const outcome = evaluateProtocolApproval(approvals, 6, 1);
      expect(outcome.fullyApproved).toBe(true);
      expect(outcome.approvedCount).toBe(6);
    });

    it('is not fully approved while any member has not approved', () => {
      const approvals = [
        { membershipId: '1', approved: true },
        { membershipId: '2', approved: false },
      ];
      const outcome = evaluateProtocolApproval(approvals, 6, 1);
      expect(outcome.fullyApproved).toBe(false);
    });
  });
});
