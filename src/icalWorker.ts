// The thread that works out a calendar's file (icalLink.ts): one question, one answer.
import { parentPort, workerData } from 'node:worker_threads';
import { meetingsIn } from './ical';

parentPort!.postMessage(meetingsIn(workerData));
