"use strict";
const {test}=require('node:test'),assert=require('node:assert/strict');
const {relativeWhen,composeNote}=require('../scripts/lib/copy');
test('ongoing events use the verified end date rather than a past opening date',()=>{assert.equal(relativeWhen('2026-12-16','2026-11-13','2027-01-03'),'running through January 3');assert.throws(()=>relativeWhen('2026-12-16','2026-11-13','2026-11-15'),/ended/);});
test('new and same-day events retain truthful timing',()=>{assert.equal(relativeWhen('2026-12-16','2026-12-18','2026-12-20'),'this weekend');assert.equal(relativeWhen('2026-12-16','2026-12-16','2026-12-16'),'running through December 16');});
test('weekly intro contains greeting, actual story preview and a reply question',()=>{const note=composeNote({issueIso:'2026-12-16',tip:{id:'light-fixtures',title:'Clean your light fixtures',topic:'cleaning light fixtures'},event:{eventId:'lights',title:'The Light Park',startDate:'2026-11-13',endDate:'2027-01-03'},usedIndex:new Set()});assert.equal(note.greeting,'Hey friends,');assert.equal(note.paragraphs.length,3);assert.match(note.paragraphs[1],/Inside this week: Clean your light fixtures/);assert.match(note.paragraphs[2],/Hit reply/);assert.ok(!note.paragraphs.join(' ').includes('on Friday, November 13'));});

test('personal messages keep the restored two-to-four sentence rule',()=>{const {noteLengthAllowed}=require('../scripts/lib/copy');assert.ok(noteLengthAllowed('A useful sentence. '.repeat(4)));assert.ok(!noteLengthAllowed('A useful sentence. '.repeat(5)));assert.ok(!noteLengthAllowed('Only one sentence.'));});
