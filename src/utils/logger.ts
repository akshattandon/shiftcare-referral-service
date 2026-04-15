import winston from 'winston';
import DailyRotateFile from 'winston-daily-rotate-file';
import { config } from '../config';

const { combine, timestamp, json, colorize, simple } = winston.format;

export const logger = winston.createLogger({
  level: config.logLevel,
  defaultMeta: { service: 'shiftcare-referral-service' },
  transports: [
    new winston.transports.Console({ format: combine(colorize(), simple()) }),
    new DailyRotateFile({
      filename: 'logs/referral-%DATE%.log',
      datePattern: 'YYYY-MM-DD',
      maxFiles: '5d',
      maxSize: '10m',
      format: combine(timestamp(), json()),
    }),
    new DailyRotateFile({
      filename: 'logs/referral-error-%DATE%.log',
      level: 'error',
      datePattern: 'YYYY-MM-DD',
      maxFiles: '5d',
      maxSize: '10m',
      format: combine(timestamp(), json()),
    }),
  ],
});
