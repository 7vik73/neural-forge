import { Inject, Injectable } from '@nestjs/common';
import { Database } from '../infrastructure/database.js';
import { MicrosoftClient } from '../providers/microsoft-client.js';
import { TelegramClient } from '../providers/telegram-client.js';
import { AppExecutors } from './apps-executor.js';
import { ConnectionTests } from './connection-tests.js';
import { EmailMailbox } from './email-mailbox.js';
import { GoogleOAuth } from './google-oauth.js';
import { MicrosoftOAuth } from './microsoft-oauth.js';
import { ResourceDiscovery } from './resource-discovery.js';
@Injectable()
export class Connections {
  private readonly credentials: CredentialStore;
  private readonly checks: NodeConnectionChecks;
  readonly apps = new AppExecutors(this);
  readonly mailbox = new EmailMailbox(this);
  private readonly googleOAuth: GoogleOAuth;
  private readonly microsoftOAuth: MicrosoftOAuth;
  private readonly microsoftClient: MicrosoftClient;
  private readonly telegramClient: TelegramClient;
  private readonly probes: ConnectionTests;
  private readonly discovery: ResourceDiscovery;
  constructor(@Inject(Database) db: Database) {
    this.credentials = new CredentialStore(db);
    this.checks = new NodeConnectionChecks(db, this);
    this.googleOAuth = new GoogleOAuth(db, this);
    this.microsoftOAuth = new MicrosoftOAuth(db, this);
    this.microsoftClient = new MicrosoftClient(db, this);
    this.telegramClient = new TelegramClient(this);
    this.probes = new ConnectionTests(db, this);
    this.discovery = new ResourceDiscovery(this);
  }
  list(...args: Parameters<CredentialStore['list']>) {
    return this.credentials.list(...args);
  }
  save(...args: Parameters<CredentialStore['save']>) {
    return this.credentials.save(...args);
  }
  get(...args: Parameters<CredentialStore['get']>) {
    return this.credentials.get(...args);
  }
  assertNode(...args: Parameters<NodeConnectionChecks['assertNode']>) {
    return this.checks.assertNode(...args);
  }
  assertApp(...args: Parameters<NodeConnectionChecks['assertApp']>) {
    return this.checks.assertApp(...args);
  }
  storedCredentials(...args: Parameters<CredentialStore['storedCredentials']>) {
    return this.credentials.storedCredentials(...args);
  }
  oauth(...args: Parameters<GoogleOAuth['oauth']>) {
    return this.googleOAuth.oauth(...args);
  }
  authorize(...args: Parameters<GoogleOAuth['authorize']>) {
    return this.googleOAuth.authorize(...args);
  }
  callback(...args: Parameters<GoogleOAuth['callback']>) {
    return this.googleOAuth.callback(...args);
  }
  google(...args: Parameters<GoogleOAuth['google']>) {
    return this.googleOAuth.google(...args);
  }
  microsoftTenant(...args: Parameters<MicrosoftOAuth['microsoftTenant']>) {
    return this.microsoftOAuth.microsoftTenant(...args);
  }
  microsoftAuthorize(...args: Parameters<MicrosoftOAuth['microsoftAuthorize']>) {
    return this.microsoftOAuth.microsoftAuthorize(...args);
  }
  microsoftScopes(...args: Parameters<MicrosoftOAuth['microsoftScopes']>) {
    return this.microsoftOAuth.microsoftScopes(...args);
  }
  microsoftToken(...args: Parameters<MicrosoftOAuth['microsoftToken']>) {
    return this.microsoftOAuth.microsoftToken(...args);
  }
  microsoftCallback(...args: Parameters<MicrosoftOAuth['microsoftCallback']>) {
    return this.microsoftOAuth.microsoftCallback(...args);
  }
  microsoft(...args: Parameters<MicrosoftClient['microsoft']>) {
    return this.microsoftClient.microsoft(...args);
  }
  telegram(...args: Parameters<TelegramClient['telegram']>) {
    return this.telegramClient.telegram(...args);
  }
  telegramSnapshot(...args: Parameters<TelegramClient['telegramSnapshot']>) {
    return this.telegramClient.telegramSnapshot(...args);
  }
  test(...args: Parameters<ConnectionTests['test']>) {
    return this.probes.test(...args);
  }
  resources(...args: Parameters<ResourceDiscovery['resources']>) {
    return this.discovery.resources(...args);
  }
}

import { CredentialStore } from './credential-store.js';
import { NodeConnectionChecks } from './node-connection-checks.js';
