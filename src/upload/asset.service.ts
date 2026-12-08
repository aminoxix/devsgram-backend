import {
  BlobSASPermissions,
  BlobServiceClient,
  generateBlobSASQueryParameters,
  StorageSharedKeyCredential,
} from '@azure/storage-blob';
import { randomUUID } from 'crypto';
import { AssetDTO } from './dto';
import { HttpException, Injectable } from '@nestjs/common';

// Matches what the frontend actually picks/records: images and PDFs for the
// post composer, video/audio for the post composer and the reel composer.
// Anything else is rejected rather than silently accepted -- an allowlist,
// not a denylist, since the cost of missing a legitimate type (a quick
// addition here) is much lower than the cost of accepting an arbitrary one.
const ALLOWED_EXTENSIONS = new Set([
  'jpg',
  'jpeg',
  'png',
  'gif',
  'webp',
  'pdf',
  'mp4',
  'mov',
  'webm',
  'mp3',
  'wav',
  'm4a',
]);

function safeExtension(fileName: string): string {
  const match = /\.([a-zA-Z0-9]+)$/.exec(fileName);
  const ext = match?.[1]?.toLowerCase();
  if (!ext || !ALLOWED_EXTENSIONS.has(ext)) {
    throw new HttpException('Unsupported file type', 400);
  }
  return ext;
}

@Injectable()
export class AssetService {
  // upload assets for post
  //
  // The client only ever supplies a filename to describe what KIND of file
  // this is (so the right extension lands on the blob) -- the actual blob
  // name is always server-generated. Trusting the client's filename as the
  // blob name directly would let any authenticated user overwrite another
  // user's existing blob by guessing/reusing its name, and would accept any
  // extension with no cap on what gets written to the storage account.
  async upload({ fileName }: AssetDTO, userId: string): Promise<string> {
    const ext = safeExtension(fileName);
    const blobName = `${userId}/${randomUUID()}.${ext}`;
    try {
      // Initialize Azure Blob Service client
      const accountName = process.env.AZURE_BLOB_STORAGE_ACCOUNT_NAME;
      const accountKey = process.env.AZURE_BLOB_STORAGE_PRIMARY_KEY;
      const containerName = process.env.AZURE_BLOB_STORAGE_CONTAINER_NAME;

      const sharedKeyCredential = new StorageSharedKeyCredential(
        accountName,
        accountKey,
      );
      const blobServiceClient = new BlobServiceClient(
        `https://${accountName}.blob.core.windows.net`,
        sharedKeyCredential,
      );
      const containerClient =
        blobServiceClient.getContainerClient(containerName);

      // Check if container exists
      if (!(await containerClient.exists())) {
        throw new HttpException(
          `Container '${containerName}' does not exist`,
          404,
        );
      }

      const blobClient = containerClient.getBlobClient(blobName);
      const permissions = new BlobSASPermissions();
      permissions.write = true;
      permissions.create = true;
      permissions.add = true;

      // Generate SAS token
      const sasToken = generateBlobSASQueryParameters(
        {
          containerName: containerName,
          blobName: blobName,
          permissions: permissions, // Write permission
          startsOn: new Date(),
          expiresOn: new Date(new Date().valueOf() + 3600 * 1000), // 1 hour from now
        },
        sharedKeyCredential,
      ).toString();

      // Construct pre-signed URL
      const url = `${blobClient.url}?${sasToken}`;

      // Return the pre-signed URL
      return url;
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }
      throw new HttpException('Something went wrong', 500);
    }
  }
}
