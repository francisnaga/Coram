/// <reference path="../src/types/express.d.ts" />
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { honestReply } from '../src/routes/captureRoutes';

test('a reply never claims work the server did not do', () => {
  for (const claim of ['I have added the hearing.', 'Done, it is on your diary.', 'I’ve scheduled it for Monday.', 'I sent Chidi a reminder.', 'Moved it.', 'Done.', 'Added to your diary.']) {
    assert.match(honestReply(claim, 0)!, /not changed anything/);
    assert.equal(honestReply(claim, 1), '');
  }
  assert.equal(honestReply('The hearing has been moved.', 2), '');
});

test('ordinary answers are left alone', () => {
  for (const answer of ['You have two hearings this week.', 'The motion has been adjourned before. It is on 12 January.', 'Which Okeke matter do you mean?']) {
    assert.equal(honestReply(answer, 0), answer);
  }
});
