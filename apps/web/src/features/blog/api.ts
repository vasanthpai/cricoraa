import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { removeImage, uploadImage } from '../../lib/images';
import { supabase } from '../../lib/supabase';
import type { StatsQuery } from './markdown';
import type { Post, PostDraft } from './posts';
import { statsRequest, type StatsAnswer } from './stats';

function client() {
  if (!supabase) throw new Error('Supabase is not configured');
  return supabase;
}

const POST_COLUMNS =
  'id, slug, title, summary, body, cover_path, status, publish_at, created_at, updated_at';

export const blogKeys = {
  all: ['blog'] as const,
  posts: ['blog', 'posts'] as const,
  post: (id: string) => ['blog', 'post', id] as const,
  stat: (query: StatsQuery) => ['blog', 'stat', JSON.stringify(statsRequest(query))] as const,
  excluded: ['blog', 'excluded'] as const,
};

/** Every post, for admins. Readers only ever get published ones (RLS). */
export function usePosts() {
  return useQuery({
    queryKey: blogKeys.posts,
    queryFn: async () => {
      const { data, error } = await client()
        .from('posts')
        .select(POST_COLUMNS)
        .order('updated_at', { ascending: false });
      if (error) throw error;
      return data as Post[];
    },
  });
}

/**
 * What readers see: published posts whose time has come. Admins could read drafts too (RLS), so
 * the public list asks for published ones only.
 */
export function usePublishedPosts() {
  return useQuery({
    queryKey: [...blogKeys.all, 'published'],
    queryFn: async () => {
      const { data, error } = await client()
        .from('posts')
        .select(POST_COLUMNS)
        .eq('status', 'published')
        .lte('publish_at', new Date().toISOString())
        .order('publish_at', { ascending: false })
        .limit(100);
      if (error) throw error;
      return data as Post[];
    },
  });
}

/** One post by its link: `null` when there is none, or the reader may not see it yet. */
export function usePostBySlug(slug: string) {
  return useQuery({
    queryKey: [...blogKeys.all, 'slug', slug],
    queryFn: async () => {
      const { data, error } = await client()
        .from('posts')
        .select(POST_COLUMNS)
        .eq('slug', slug)
        .maybeSingle();
      if (error) throw error;
      return data as Post | null;
    },
  });
}

export function usePost(id: string | null) {
  return useQuery({
    queryKey: blogKeys.post(id ?? ''),
    enabled: id !== null,
    queryFn: async () => {
      const { data, error } = await client()
        .from('posts')
        .select(POST_COLUMNS)
        .eq('id', id!)
        .maybeSingle();
      if (error) throw error;
      return data as Post | null;
    },
  });
}

/** Postgres's message for a slug that is taken. */
export const isSlugTaken = (error: unknown) =>
  typeof error === 'object' && error !== null && (error as { code?: string }).code === '23505';

export type PostChange = Partial<PostDraft & Pick<Post, 'status' | 'publish_at' | 'cover_path'>>;

/** Creates the post when it has no id yet. Returns the saved post. */
export function useSavePost() {
  const queries = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, change }: { id: string | null; change: PostChange }) => {
      const request = id
        ? client().from('posts').update(change).eq('id', id)
        : // A new post always comes from the editor with its title and link.
          client()
            .from('posts')
            .insert(change as PostDraft & PostChange);
      const { data, error } = await request.select(POST_COLUMNS).single();
      if (error) throw error;
      return data as Post;
    },
    onSuccess: (post) => {
      queries.setQueryData(blogKeys.post(post.id), post);
      void queries.invalidateQueries({ queryKey: blogKeys.posts });
    },
  });
}

/** Covers sit in the post's own folder; the old picture goes once the new one is saved. */
export function useSaveCover(post: Post) {
  const save = useSavePost();
  return useMutation({
    mutationFn: async (file: File | null) => {
      const path = file ? await uploadImage(`posts/${post.id}`, file, 'cover') : null;
      await save.mutateAsync({ id: post.id, change: { cover_path: path } });
      if (post.cover_path && post.cover_path !== path) await removeImage(post.cover_path);
    },
  });
}

export function useDeletePost() {
  const queries = useQueryClient();
  return useMutation({
    mutationFn: async (post: Post) => {
      const { error } = await client().from('posts').delete().eq('id', post.id);
      if (error) throw error;
      if (post.cover_path) await removeImage(post.cover_path);
    },
    onSuccess: () => queries.invalidateQueries({ queryKey: blogKeys.posts }),
  });
}

/** A stats block's live figures. Anyone may ask; only public matches count. */
export function useBlogStat(query: StatsQuery) {
  return useQuery({
    queryKey: blogKeys.stat(query),
    staleTime: 60_000,
    retry: false,
    queryFn: async () => {
      const { data, error } = await client().rpc('blog_stat', { p_block: statsRequest(query) });
      if (error) throw error;
      return data as unknown as StatsAnswer;
    },
  });
}

export type ExcludedPlayer = { player_id: string; excluded_at: string; name: string };

export function useExcludedPlayers() {
  return useQuery({
    queryKey: blogKeys.excluded,
    queryFn: async () => {
      const { data, error } = await client()
        .from('excluded_players')
        .select('player_id, excluded_at, players(name)')
        .order('excluded_at', { ascending: false });
      if (error) throw error;
      return data.map((row) => ({
        player_id: row.player_id,
        excluded_at: row.excluded_at,
        name: (row.players as { name: string } | null)?.name ?? 'A deleted player',
      })) as ExcludedPlayer[];
    },
  });
}

/** Leaves a player out of every stats block, or puts them back. */
export function useExcludePlayer() {
  const queries = useQueryClient();
  return useMutation({
    mutationFn: async ({ playerId, excluded }: { playerId: string; excluded: boolean }) => {
      const { error } = excluded
        ? await client()
            .from('excluded_players')
            .upsert({ player_id: playerId }, { ignoreDuplicates: true })
        : await client().from('excluded_players').delete().eq('player_id', playerId);
      if (error) throw error;
    },
    onSuccess: () => queries.invalidateQueries({ queryKey: ['blog'] }),
  });
}
