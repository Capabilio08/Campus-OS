/** Plain-language outcome for an invite attempt, by API status. */
export function inviteMessage(status: number): { kind: 'ok' | 'error'; text: string } {
  switch (status) {
    case 201: return { kind: 'ok', text: 'Invite sent. They will get an email with a link to choose a password.' };
    case 400: return { kind: 'error', text: 'Check the email address, name and role, then try again.' };
    case 403: return { kind: 'error', text: 'Your role does not allow inviting people.' };
    case 409: return { kind: 'error', text: 'That email already has an account.' };
    case 0: return { kind: 'error', text: 'The college service is not reachable. Try again in a moment.' };
    default: return { kind: 'error', text: 'Something went wrong. The invite was not sent.' };
  }
}
