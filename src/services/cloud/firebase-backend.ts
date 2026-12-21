import { initializeApp } from 'firebase/app'
import {
  browserLocalPersistence,
  createUserWithEmailAndPassword,
  indexedDBLocalPersistence,
  initializeAuth,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
} from 'firebase/auth'
import type { FirebaseApp } from 'firebase/app'
import type { CollectionReference, DocumentReference, Firestore } from 'firebase/firestore/lite'
import type * as FirestoreLiteModule from 'firebase/firestore/lite'
import type { ProjectSummary } from '../../engine/types'
import { CloudError, createShareId, SHARE_ID_PATTERN } from './cloud-backend'
import type { CloudBackend, CloudProjectRecord } from './cloud-backend'
import type { FirebaseWebConfig } from './firebase-config'

/**
 * Firestore layout (enforced by firestore.rules):
 *
 *   users/{uid}/projects/{projectId}
 *     name, updatedAt (ISO string), savedAt (server time), schemaVersion,
 *     chunkCount, size
 *   users/{uid}/projects/{projectId}/chunks/{index}
 *     data: one slice of the serialized project JSON
 *
 * Projects (images included) can exceed Firestore's 1 MiB document limit, so
 * the JSON is split into ≤ CHUNK_SIZE slices written in one atomic batch.
 * Only the owner can read or write anything under users/{uid}.
 *
 *   shares/{shareId}                 ownerUid, projectId, name, updatedAt, savedAt, chunkCount, size
 *   shares/{shareId}/chunks/{index}  data
 *
 * A share is a read-only snapshot: anyone with the (unguessable) id can read
 * it; only its owner can create, update, list or delete it.
 */
export const CHUNK_SIZE = 700_000
/** Firestore batches are capped at 500 writes; keep well under. */
export const MAX_CHUNKS = 400

export function splitIntoChunks(serialized: string, size = CHUNK_SIZE): string[] {
  const chunks: string[] = []
  for (let offset = 0; offset < serialized.length; offset += size) chunks.push(serialized.slice(offset, offset + size))
  return chunks.length > 0 ? chunks : ['']
}

const AUTH_MESSAGES: Record<string, string> = {
  'auth/invalid-email': 'That email address is not valid.',
  'auth/missing-password': 'Enter your password.',
  'auth/weak-password': 'Use a password with at least 6 characters.',
  'auth/email-already-in-use': 'An account already exists for that email. Sign in instead.',
  'auth/invalid-credential': 'Email or password is incorrect.',
  'auth/wrong-password': 'Email or password is incorrect.',
  'auth/user-not-found': 'Email or password is incorrect.',
  'auth/user-disabled': 'This account has been disabled.',
  'auth/too-many-requests': 'Too many attempts. Wait a moment and try again.',
  'auth/network-request-failed': 'Network error. Check your connection and try again.',
  'permission-denied': 'You do not have access to that project.',
  unavailable: 'The cloud service is unreachable. Your work is still saved in this browser.',
  'resource-exhausted': 'Cloud storage quota exceeded.',
}

function toCloudError(error: unknown, fallback: string): CloudError {
  const code = typeof error === 'object' && error && 'code' in error ? String((error as { code: unknown }).code) : 'unknown'
  return new CloudError(AUTH_MESSAGES[code] ?? fallback, code, { cause: error })
}

export function createFirebaseBackend(config: FirebaseWebConfig): CloudBackend {
  const app = initializeApp(config)
  // No popup/redirect resolver: email/password only, so no auth iframe is loaded.
  const auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] })
  const firestore = lazyFirestore(app)

  /** Writes a share snapshot (metadata + chunks) atomically, deleting leftover chunks from a larger previous version. */
  async function writeShare(uid: string, shareId: string, projectId: string, name: string, serialized: string, previousCount: number) {
    const chunks = splitIntoChunks(serialized)
    if (chunks.length > MAX_CHUNKS) throw new CloudError('Project is too large to share.', 'too-large')
    try {
      const { fs, db, shareRef, shareChunkRef } = await firestore()
      const batch = fs.writeBatch(db)
      batch.set(shareRef(shareId), {
        ownerUid: uid,
        projectId,
        name,
        updatedAt: new Date().toISOString(),
        savedAt: fs.serverTimestamp(),
        chunkCount: chunks.length,
        size: serialized.length,
      })
      chunks.forEach((data, index) => batch.set(shareChunkRef(shareId, index), { data }))
      for (let index = chunks.length; index < Math.min(previousCount, MAX_CHUNKS); index += 1) batch.delete(shareChunkRef(shareId, index))
      await batch.commit()
    } catch (error) {
      throw toCloudError(error, 'Could not publish the share link.')
    }
  }

  return {
    onAuthChanged: (listener) =>
      onAuthStateChanged(auth, (user) => listener(user ? { uid: user.uid, email: user.email } : null)),

    async signIn(email, password) {
      try {
        await signInWithEmailAndPassword(auth, email, password)
      } catch (error) {
        throw toCloudError(error, 'Sign-in failed.')
      }
    },
    async signUp(email, password) {
      try {
        await createUserWithEmailAndPassword(auth, email, password)
      } catch (error) {
        throw toCloudError(error, 'Could not create the account.')
      }
    },
    async signOut() {
      await firebaseSignOut(auth)
    },
    async sendPasswordReset(email) {
      try {
        await sendPasswordResetEmail(auth, email)
      } catch (error) {
        throw toCloudError(error, 'Could not send the reset email.')
      }
    },

    async listProjects(uid) {
      try {
        const { fs, projectsRef } = await firestore()
        const snapshot = await fs.getDocs(projectsRef(uid))
        const summaries: ProjectSummary[] = []
        for (const entry of snapshot.docs) {
          const data = entry.data()
          if (typeof data.name === 'string' && typeof data.updatedAt === 'string') {
            summaries.push({ id: entry.id, name: data.name, updatedAt: data.updatedAt })
          }
        }
        return summaries
      } catch (error) {
        throw toCloudError(error, 'Could not list cloud projects.')
      }
    },

    async loadProject(uid, id): Promise<CloudProjectRecord | null> {
      try {
        const { fs, projectRef, chunkRef } = await firestore()
        const meta = await fs.getDoc(projectRef(uid, id))
        if (!meta.exists()) return null
        const data = meta.data()
        const count = Number(data.chunkCount)
        if (!Number.isInteger(count) || count < 1 || count > MAX_CHUNKS) throw new CloudError('Cloud project data is damaged.', 'invalid-data')
        const chunks = await Promise.all(Array.from({ length: count }, (_, index) => fs.getDoc(chunkRef(uid, id, index))))
        const parts = chunks.map((chunk) => chunk.data()?.data)
        if (!parts.every((part): part is string => typeof part === 'string')) throw new CloudError('Cloud project data is incomplete.', 'invalid-data')
        return {
          summary: { id, name: String(data.name), updatedAt: String(data.updatedAt) },
          serialized: parts.join(''),
        }
      } catch (error) {
        if (error instanceof CloudError) throw error
        throw toCloudError(error, 'Could not load the cloud project.')
      }
    },

    async saveProject(uid, summary, serialized) {
      const chunks = splitIntoChunks(serialized)
      if (chunks.length > MAX_CHUNKS) throw new CloudError('Project is too large to sync.', 'too-large')
      try {
        const { fs, db, projectRef, chunkRef } = await firestore()
        // Read the previous chunk count so stale trailing chunks are deleted in the same batch.
        const previous = await fs.getDoc(projectRef(uid, summary.id))
        const previousCount = previous.exists() ? Number(previous.data().chunkCount) || 0 : 0
        const batch = fs.writeBatch(db)
        chunks.forEach((data, index) => batch.set(chunkRef(uid, summary.id, index), { data }))
        for (let index = chunks.length; index < Math.min(previousCount, MAX_CHUNKS); index += 1) batch.delete(chunkRef(uid, summary.id, index))
        batch.set(projectRef(uid, summary.id), {
          name: summary.name,
          updatedAt: summary.updatedAt,
          savedAt: fs.serverTimestamp(),
          chunkCount: chunks.length,
          size: serialized.length,
        })
        await batch.commit()
      } catch (error) {
        throw toCloudError(error, 'Could not save to the cloud.')
      }
    },

    async removeProject(uid, id) {
      try {
        const { fs, db, projectRef, chunkRef } = await firestore()
        const meta = await fs.getDoc(projectRef(uid, id))
        if (!meta.exists()) return
        const count = Math.min(Number(meta.data().chunkCount) || 0, MAX_CHUNKS)
        const batch = fs.writeBatch(db)
        for (let index = 0; index < count; index += 1) batch.delete(chunkRef(uid, id, index))
        batch.delete(projectRef(uid, id))
        await batch.commit()
      } catch (error) {
        throw toCloudError(error, 'Could not delete the cloud project.')
      }
    },

    async createShare(uid, projectId, name, serialized) {
      const shareId = createShareId()
      await writeShare(uid, shareId, projectId, name, serialized, 0)
      return shareId
    },

    async updateShare(uid, shareId, projectId, name, serialized) {
      const { fs, shareRef } = await firestore()
      const previous = await fs.getDoc(shareRef(shareId)).catch((error: unknown) => {
        throw toCloudError(error, 'Could not update the share link.')
      })
      if (!previous.exists()) throw new CloudError('This share link no longer exists.', 'not-found')
      await writeShare(uid, shareId, projectId, name, serialized, Number(previous.data().chunkCount) || 0)
    },

    async findShare(uid, projectId) {
      try {
        const { fs, db } = await firestore()
        const snapshot = await fs.getDocs(
          fs.query(fs.collection(db, 'shares'), fs.where('ownerUid', '==', uid), fs.where('projectId', '==', projectId), fs.limit(1)),
        )
        const entry = snapshot.docs[0]
        return entry ? { id: entry.id, projectId, updatedAt: String(entry.data().updatedAt) } : null
      } catch (error) {
        throw toCloudError(error, 'Could not check the share link.')
      }
    },

    async revokeShare(_uid, shareId) {
      try {
        const { fs, db, shareRef, shareChunkRef } = await firestore()
        const meta = await fs.getDoc(shareRef(shareId))
        if (!meta.exists()) return
        const count = Math.min(Number(meta.data().chunkCount) || 0, MAX_CHUNKS)
        const batch = fs.writeBatch(db)
        for (let index = 0; index < count; index += 1) batch.delete(shareChunkRef(shareId, index))
        batch.delete(shareRef(shareId))
        await batch.commit()
      } catch (error) {
        throw toCloudError(error, 'Could not revoke the share link.')
      }
    },

    async loadShare(shareId) {
      if (!SHARE_ID_PATTERN.test(shareId)) return null
      try {
        const { fs, shareRef, shareChunkRef } = await firestore()
        const meta = await fs.getDoc(shareRef(shareId))
        if (!meta.exists()) return null
        const data = meta.data()
        const count = Number(data.chunkCount)
        if (!Number.isInteger(count) || count < 1 || count > MAX_CHUNKS) throw new CloudError('This shared animation is damaged.', 'invalid-data')
        const chunks = await Promise.all(Array.from({ length: count }, (_, index) => fs.getDoc(shareChunkRef(shareId, index))))
        const parts = chunks.map((chunk) => chunk.data()?.data)
        if (!parts.every((part): part is string => typeof part === 'string')) throw new CloudError('This shared animation is incomplete.', 'invalid-data')
        return { name: String(data.name), serialized: parts.join('') }
      } catch (error) {
        if (error instanceof CloudError) throw error
        throw toCloudError(error, 'Could not load the shared animation.')
      }
    },
  }
}

/**
 * Firestore is only needed once a signed-in user syncs, so it is imported on
 * first use. The "lite" REST client is used: MotionStudio needs one-off reads
 * and atomic batch writes, not realtime listeners or offline persistence.
 */
type FirestoreLite = typeof FirestoreLiteModule

interface FirestoreHandles {
  fs: FirestoreLite
  db: Firestore
  projectsRef: (uid: string) => CollectionReference
  projectRef: (uid: string, id: string) => DocumentReference
  chunkRef: (uid: string, id: string, index: number) => DocumentReference
  shareRef: (shareId: string) => DocumentReference
  shareChunkRef: (shareId: string, index: number) => DocumentReference
}

function lazyFirestore(app: FirebaseApp): () => Promise<FirestoreHandles> {
  let loading: Promise<FirestoreHandles> | null = null
  return () => {
    loading ??= import('firebase/firestore/lite').then((fs) => {
      const db = fs.getFirestore(app)
      return {
        fs,
        db,
        projectsRef: (uid) => fs.collection(db, 'users', uid, 'projects'),
        projectRef: (uid, id) => fs.doc(db, 'users', uid, 'projects', id),
        chunkRef: (uid, id, index) => fs.doc(db, 'users', uid, 'projects', id, 'chunks', String(index)),
        shareRef: (shareId) => fs.doc(db, 'shares', shareId),
        shareChunkRef: (shareId, index) => fs.doc(db, 'shares', shareId, 'chunks', String(index)),
      }
    })
    return loading
  }
}
