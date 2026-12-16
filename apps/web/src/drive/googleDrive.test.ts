import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  DriveConflictError,
  extractDriveFileId,
  saveDriveErdFile,
} from './googleDrive';
import { DrivePoller } from './driveSync';
import { SAMPLE_ORACLE_DOCUMENT } from '../model/sampleData';

describe('Serverless Google Drive Client & Sync', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('extracts Google Drive File ID from share URLs, app links, and raw IDs', () => {
    expect(
      extractDriveFileId('https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/view?usp=sharing')
    ).toBe('1AbCdEfGhIjKlMnOpQrStUvWxYz');

    expect(
      extractDriveFileId('https://drive.google.com/open?id=1AbCdEfGhIjKlMnOpQrStUvWxYz')
    ).toBe('1AbCdEfGhIjKlMnOpQrStUvWxYz');

    expect(
      extractDriveFileId('https://team-erd.github.io/oracle-erd/?fileId=1AbCdEfGhIjKlMnOpQrStUvWxYz')
    ).toBe('1AbCdEfGhIjKlMnOpQrStUvWxYz');

    expect(extractDriveFileId('1AbCdEfGhIjKlMnOpQrStUvWxYz')).toBe('1AbCdEfGhIjKlMnOpQrStUvWxYz');
    expect(extractDriveFileId('not a valid link!')).toBeNull();
    expect(extractDriveFileId('')).toBeNull();
  });

  it('throws DriveConflictError if remote version changed before saving', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          id: 'file_1234567890',
          name: 'team.erd.json',
          version: '5',
          modifiedTime: '2026-12-16T01:00:00Z',
          lastModifyingUser: { displayName: '김개발' },
          capabilities: { canEdit: true },
        }),
        { status: 200 }
      )
    );

    await expect(
      saveDriveErdFile('fake_token', 'file_1234567890', SAMPLE_ORACLE_DOCUMENT, {
        expectedRevisionId: '4',
      })
    ).rejects.toThrow(DriveConflictError);

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('saves cleanly when expectedRevisionId matches remote version (with cache: no-store)', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: 'file_1234567890',
            name: 'team.erd.json',
            version: '4',
            capabilities: { canEdit: true },
          }),
          { status: 200 }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: 'file_1234567890',
            name: 'team.erd.json',
            version: '5',
            lastModifyingUser: { displayName: '나' },
            capabilities: { canEdit: true },
          }),
          { status: 200 }
        )
      );

    const saved = await saveDriveErdFile('fake_token', 'file_1234567890', SAMPLE_ORACLE_DOCUMENT, {
      expectedRevisionId: '4',
    });

    expect(saved.revisionId).toBe('5');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ cache: 'no-store' });
  });

  it('DrivePoller detects remote version update and permission demotion', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          id: 'file_1234567890',
          name: 'team.erd.json',
          version: '99',
          lastModifyingUser: { displayName: '박팀장' },
          capabilities: { canEdit: false },
        }),
        { status: 200 }
      )
    );

    const onRemoteUpdate = vi.fn();
    const onRoleChanged = vi.fn();

    const poller = new DrivePoller({
      accessToken: 'fake_token',
      fileId: 'file_1234567890',
      getKnownRevisionId: () => '1',
      getKnownRole: () => 'editor',
      onRemoteUpdateDetected: onRemoteUpdate,
      onRoleChanged: onRoleChanged,
    });

    await poller.pollOnce();
    poller.stop();

    expect(onRoleChanged).toHaveBeenCalledWith('viewer', expect.objectContaining({ revisionId: '99' }));
    expect(onRemoteUpdate).toHaveBeenCalledWith(expect.objectContaining({ lastModifiedBy: '박팀장' }));
  });
});
