export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  public: {
    Tables: {
      format_presets: {
        Row: {
          conditions: Json
          key: string
          name: string
          schema_version: number
          sort_order: number
          status: string
          updated_at: string
        }
        Insert: {
          conditions: Json
          key: string
          name: string
          schema_version?: number
          sort_order?: number
          status?: string
          updated_at?: string
        }
        Update: {
          conditions?: Json
          key?: string
          name?: string
          schema_version?: number
          sort_order?: number
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      match_events: {
        Row: {
          client_id: string
          created_at: string
          created_by: string
          id: number
          match_id: string
          payload: Json
          seq: number
          type: string
        }
        Insert: {
          client_id: string
          created_at?: string
          created_by: string
          id?: number
          match_id: string
          payload: Json
          seq: number
          type: string
        }
        Update: {
          client_id?: string
          created_at?: string
          created_by?: string
          id?: number
          match_id?: string
          payload?: Json
          seq?: number
          type?: string
        }
        Relationships: []
      }
      match_players: {
        Row: {
          is_captain: boolean
          is_keeper: boolean
          match_id: string
          player_id: string
          team_id: string
        }
        Insert: {
          is_captain?: boolean
          is_keeper?: boolean
          match_id: string
          player_id: string
          team_id: string
        }
        Update: {
          is_captain?: boolean
          is_keeper?: boolean
          match_id?: string
          player_id?: string
          team_id?: string
        }
        Relationships: []
      }
      match_snapshots: {
        Row: {
          last_seq: number
          match_id: string
          result: Json | null
          state: Json
          updated_at: string
        }
        Insert: {
          last_seq: number
          match_id: string
          result?: Json | null
          state: Json
          updated_at?: string
        }
        Update: {
          last_seq?: number
          match_id?: string
          result?: Json | null
          state?: Json
          updated_at?: string
        }
        Relationships: []
      }
      matches: {
        Row: {
          away_team_id: string
          conditions_version: number
          created_at: string
          created_by: string
          ground: string | null
          home_team_id: string
          id: string
          playing_conditions: Json
          scheduled_at: string | null
          scorer_id: string | null
          scorer_lock_expires_at: string | null
          status: string
          toss: Json | null
          visibility: string
        }
        Insert: {
          away_team_id: string
          conditions_version?: number
          created_at?: string
          created_by?: string
          ground?: string | null
          home_team_id: string
          id?: string
          playing_conditions: Json
          scheduled_at?: string | null
          scorer_id?: string | null
          scorer_lock_expires_at?: string | null
          status?: string
          toss?: Json | null
          visibility?: string
        }
        Update: {
          away_team_id?: string
          conditions_version?: number
          created_at?: string
          created_by?: string
          ground?: string | null
          home_team_id?: string
          id?: string
          playing_conditions?: Json
          scheduled_at?: string | null
          scorer_id?: string | null
          scorer_lock_expires_at?: string | null
          status?: string
          toss?: Json | null
          visibility?: string
        }
        Relationships: []
      }
      players: {
        Row: {
          batting_style: string | null
          bowling_style: string | null
          created_at: string
          id: string
          name: string
          nickname: string | null
          owner_id: string
          profile_id: string | null
        }
        Insert: {
          batting_style?: string | null
          bowling_style?: string | null
          created_at?: string
          id?: string
          name: string
          nickname?: string | null
          owner_id?: string
          profile_id?: string | null
        }
        Update: {
          batting_style?: string | null
          bowling_style?: string | null
          created_at?: string
          id?: string
          name?: string
          nickname?: string | null
          owner_id?: string
          profile_id?: string | null
        }
        Relationships: []
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          display_name: string
          id: string
        }
        Insert: {
          avatar_url?: string | null
          created_at?: string
          display_name?: string
          id: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          display_name?: string
          id?: string
        }
        Relationships: []
      }
      team_players: {
        Row: {
          added_at: string
          player_id: string
          team_id: string
        }
        Insert: {
          added_at?: string
          player_id: string
          team_id: string
        }
        Update: {
          added_at?: string
          player_id?: string
          team_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "team_players_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "team_players_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      teams: {
        Row: {
          created_at: string
          id: string
          logo_url: string | null
          name: string
          owner_id: string
          short_name: string | null
        }
        Insert: {
          created_at?: string
          id?: string
          logo_url?: string | null
          name: string
          owner_id?: string
          short_name?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          logo_url?: string | null
          name?: string
          owner_id?: string
          short_name?: string | null
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      can_read_match: { Args: { p_match_id: string }; Returns: boolean }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type PublicSchema = Database['public']

export type Tables<T extends keyof PublicSchema['Tables']> = PublicSchema['Tables'][T]['Row']
export type TablesInsert<T extends keyof PublicSchema['Tables']> = PublicSchema['Tables'][T]['Insert']
export type TablesUpdate<T extends keyof PublicSchema['Tables']> = PublicSchema['Tables'][T]['Update']
