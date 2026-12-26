
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "admin_actions": {
                  Row: {
                    "action": string,"admin_id": string | null,"created_at": string,"id": number,"match_id": string | null,"reason": string | null,"tournament_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"admin_id"?: string | null,"created_at"?: string,"id"?: never,"match_id"?: string | null,"reason"?: string | null,"tournament_id"?: string | null
                  }
                  Update: {
                    "action"?: string,"admin_id"?: string | null,"created_at"?: string,"id"?: never,"match_id"?: string | null,"reason"?: string | null,"tournament_id"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"excluded_players": {
                  Row: {
                    "excluded_at": string,"player_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "excluded_at"?: string,"player_id": string
                  }
                  Update: {
                    "excluded_at"?: string,"player_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "excluded_players_player_id_fkey"
      columns: ["player_id"]
isOneToOne: true
      referencedRelation: "players"
      referencedColumns: ["id"]
    }
                  ]
                },"format_presets": {
                  Row: {
                    "conditions": NonNullable<Json>,"key": string,"name": string,"schema_version": number,"sort_order": number,"status": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "conditions": NonNullable<Json>,"key": string,"name": string,"schema_version"?: number,"sort_order"?: number,"status"?: string,"updated_at"?: string
                  }
                  Update: {
                    "conditions"?: NonNullable<Json>,"key"?: string,"name"?: string,"schema_version"?: number,"sort_order"?: number,"status"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"group_teams": {
                  Row: {
                    "group_id": string,"stage_id": string,"team_id": string,"tournament_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "group_id": string,"stage_id": string,"team_id": string,"tournament_id": string
                  }
                  Update: {
                    "group_id"?: string,"stage_id"?: string,"team_id"?: string,"tournament_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "group_teams_group_id_stage_id_fkey"
      columns: ["group_id","stage_id"]
isOneToOne: false
      referencedRelation: "groups"
      referencedColumns: ["id","stage_id"]
    },{
      foreignKeyName: "group_teams_stage_id_tournament_id_fkey"
      columns: ["stage_id","tournament_id"]
isOneToOne: false
      referencedRelation: "stages"
      referencedColumns: ["id","tournament_id"]
    },{
      foreignKeyName: "group_teams_tournament_id_team_id_fkey"
      columns: ["tournament_id","team_id"]
isOneToOne: false
      referencedRelation: "tournament_teams"
      referencedColumns: ["tournament_id","team_id"]
    }
                  ]
                },"groups": {
                  Row: {
                    "id": string,"name": string,"sort_order": number,"stage_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: string,"name": string,"sort_order"?: number,"stage_id": string
                  }
                  Update: {
                    "id"?: string,"name"?: string,"sort_order"?: number,"stage_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "groups_stage_id_fkey"
      columns: ["stage_id"]
isOneToOne: false
      referencedRelation: "stages"
      referencedColumns: ["id"]
    }
                  ]
                },"hidden_pages": {
                  Row: {
                    "hidden_at": string,"id": number,"match_id": string | null,"reason": string,"tournament_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "hidden_at"?: string,"id"?: never,"match_id"?: string | null,"reason": string,"tournament_id"?: string | null
                  }
                  Update: {
                    "hidden_at"?: string,"id"?: never,"match_id"?: string | null,"reason"?: string,"tournament_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "hidden_pages_match_id_fkey"
      columns: ["match_id"]
isOneToOne: true
      referencedRelation: "matches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "hidden_pages_tournament_id_fkey"
      columns: ["tournament_id"]
isOneToOne: true
      referencedRelation: "tournaments"
      referencedColumns: ["id"]
    }
                  ]
                },"invites": {
                  Row: {
                    "created_at": string,"created_by": string,"expires_at": string,"id": string,"include_teams": boolean,"kind": string,"match_id": string | null,"revoked_at": string | null,"team_id": string | null,"token_hash": string,"tournament_id": string | null,"used_at": string | null,"used_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string,"expires_at": string,"id"?: string,"include_teams"?: boolean,"kind"?: string,"match_id"?: string | null,"revoked_at"?: string | null,"team_id"?: string | null,"token_hash": string,"tournament_id"?: string | null,"used_at"?: string | null,"used_by"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string,"expires_at"?: string,"id"?: string,"include_teams"?: boolean,"kind"?: string,"match_id"?: string | null,"revoked_at"?: string | null,"team_id"?: string | null,"token_hash"?: string,"tournament_id"?: string | null,"used_at"?: string | null,"used_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "invites_match_id_fkey"
      columns: ["match_id"]
isOneToOne: false
      referencedRelation: "matches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "invites_team_id_fkey"
      columns: ["team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "invites_tournament_id_fkey"
      columns: ["tournament_id"]
isOneToOne: false
      referencedRelation: "tournaments"
      referencedColumns: ["id"]
    }
                  ]
                },"match_changes": {
                  Row: {
                    "after": NonNullable<Json>,"before": NonNullable<Json>,"by_support": boolean,"changed_at": string,"changed_by": string | null,"id": number,"kind": string,"match_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "after": NonNullable<Json>,"before": NonNullable<Json>,"by_support"?: boolean,"changed_at"?: string,"changed_by"?: string | null,"id"?: never,"kind": string,"match_id": string
                  }
                  Update: {
                    "after"?: NonNullable<Json>,"before"?: NonNullable<Json>,"by_support"?: boolean,"changed_at"?: string,"changed_by"?: string | null,"id"?: never,"kind"?: string,"match_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "match_changes_match_id_fkey"
      columns: ["match_id"]
isOneToOne: false
      referencedRelation: "matches"
      referencedColumns: ["id"]
    }
                  ]
                },"match_events": {
                  Row: {
                    "client_id": string,"created_at": string,"created_by": string,"id": number,"match_id": string,"payload": NonNullable<Json>,"seq": number,"type": string
                  }
                  ComputedFields: never
                  Insert: {
                    "client_id": string,"created_at"?: string,"created_by": string,"id"?: never,"match_id": string,"payload": NonNullable<Json>,"seq": number,"type": string
                  }
                  Update: {
                    "client_id"?: string,"created_at"?: string,"created_by"?: string,"id"?: never,"match_id"?: string,"payload"?: NonNullable<Json>,"seq"?: number,"type"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "match_events_match_id_fkey"
      columns: ["match_id"]
isOneToOne: false
      referencedRelation: "matches"
      referencedColumns: ["id"]
    }
                  ]
                },"match_players": {
                  Row: {
                    "is_captain": boolean,"is_keeper": boolean,"match_id": string,"player_id": string,"team_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "is_captain"?: boolean,"is_keeper"?: boolean,"match_id": string,"player_id": string,"team_id": string
                  }
                  Update: {
                    "is_captain"?: boolean,"is_keeper"?: boolean,"match_id"?: string,"player_id"?: string,"team_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "match_players_match_id_fkey"
      columns: ["match_id"]
isOneToOne: false
      referencedRelation: "matches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "match_players_player_id_fkey"
      columns: ["player_id"]
isOneToOne: false
      referencedRelation: "players"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "match_players_team_id_fkey"
      columns: ["team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["id"]
    }
                  ]
                },"match_snapshots": {
                  Row: {
                    "last_seq": number,"match_id": string,"result": Json | null,"state": NonNullable<Json>,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "last_seq": number,"match_id": string,"result"?: Json | null,"state": NonNullable<Json>,"updated_at"?: string
                  }
                  Update: {
                    "last_seq"?: number,"match_id"?: string,"result"?: Json | null,"state"?: NonNullable<Json>,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "match_snapshots_match_id_fkey"
      columns: ["match_id"]
isOneToOne: true
      referencedRelation: "matches"
      referencedColumns: ["id"]
    }
                  ]
                },"matches": {
                  Row: {
                    "assigned_scorer_id": string | null,"away_team_id": string,"bracket_key": string | null,"conditions_version": number,"created_at": string,"created_by": string,"ground": string | null,"group_id": string | null,"home_team_id": string,"id": string,"match_number": number | null,"playing_conditions": NonNullable<Json>,"round": number | null,"scheduled_at": string | null,"scorer_device_id": string | null,"scorer_id": string | null,"scorer_lock_expires_at": string | null,"stage_id": string | null,"status": string,"toss": Json | null,"tournament_id": string | null,"visibility": string
                  }
                  ComputedFields: never
                  Insert: {
                    "assigned_scorer_id"?: string | null,"away_team_id": string,"bracket_key"?: string | null,"conditions_version"?: number,"created_at"?: string,"created_by"?: string,"ground"?: string | null,"group_id"?: string | null,"home_team_id": string,"id"?: string,"match_number"?: number | null,"playing_conditions": NonNullable<Json>,"round"?: number | null,"scheduled_at"?: string | null,"scorer_device_id"?: string | null,"scorer_id"?: string | null,"scorer_lock_expires_at"?: string | null,"stage_id"?: string | null,"status"?: string,"toss"?: Json | null,"tournament_id"?: string | null,"visibility"?: string
                  }
                  Update: {
                    "assigned_scorer_id"?: string | null,"away_team_id"?: string,"bracket_key"?: string | null,"conditions_version"?: number,"created_at"?: string,"created_by"?: string,"ground"?: string | null,"group_id"?: string | null,"home_team_id"?: string,"id"?: string,"match_number"?: number | null,"playing_conditions"?: NonNullable<Json>,"round"?: number | null,"scheduled_at"?: string | null,"scorer_device_id"?: string | null,"scorer_id"?: string | null,"scorer_lock_expires_at"?: string | null,"stage_id"?: string | null,"status"?: string,"toss"?: Json | null,"tournament_id"?: string | null,"visibility"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "matches_away_team_id_fkey"
      columns: ["away_team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "matches_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "groups"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "matches_home_team_id_fkey"
      columns: ["home_team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "matches_stage_id_fkey"
      columns: ["stage_id"]
isOneToOne: false
      referencedRelation: "stages"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "matches_tournament_id_fkey"
      columns: ["tournament_id"]
isOneToOne: false
      referencedRelation: "tournaments"
      referencedColumns: ["id"]
    }
                  ]
                },"planned_matches": {
                  Row: {
                    "bracket_key": string,"ground": string | null,"scheduled_at": string | null,"stage_id": string,"tournament_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "bracket_key": string,"ground"?: string | null,"scheduled_at"?: string | null,"stage_id": string,"tournament_id": string
                  }
                  Update: {
                    "bracket_key"?: string,"ground"?: string | null,"scheduled_at"?: string | null,"stage_id"?: string,"tournament_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "planned_matches_stage_id_tournament_id_fkey"
      columns: ["stage_id","tournament_id"]
isOneToOne: false
      referencedRelation: "stages"
      referencedColumns: ["id","tournament_id"]
    }
                  ]
                },"platform_admins": {
                  Row: {
                    "added_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "added_at"?: string,"user_id": string
                  }
                  Update: {
                    "added_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"players": {
                  Row: {
                    "batting_style": string | null,"bowling_style": string | null,"created_at": string,"id": string,"jersey_number": number | null,"name": string,"nickname": string | null,"owner_id": string,"profile_id": string | null,"role": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "batting_style"?: string | null,"bowling_style"?: string | null,"created_at"?: string,"id"?: string,"jersey_number"?: number | null,"name": string,"nickname"?: string | null,"owner_id"?: string,"profile_id"?: string | null,"role"?: string | null
                  }
                  Update: {
                    "batting_style"?: string | null,"bowling_style"?: string | null,"created_at"?: string,"id"?: string,"jersey_number"?: number | null,"name"?: string,"nickname"?: string | null,"owner_id"?: string,"profile_id"?: string | null,"role"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "players_profile_id_fkey"
      columns: ["profile_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"posts": {
                  Row: {
                    "author_id": string | null,"body": string,"cover_path": string | null,"created_at": string,"id": string,"publish_at": string | null,"slug": string,"status": string,"summary": string,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "author_id"?: string | null,"body"?: string,"cover_path"?: string | null,"created_at"?: string,"id"?: string,"publish_at"?: string | null,"slug": string,"status"?: string,"summary"?: string,"title": string,"updated_at"?: string
                  }
                  Update: {
                    "author_id"?: string | null,"body"?: string,"cover_path"?: string | null,"created_at"?: string,"id"?: string,"publish_at"?: string | null,"slug"?: string,"status"?: string,"summary"?: string,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"profiles": {
                  Row: {
                    "adult_confirmed_at": string | null,"avatar_url": string | null,"created_at": string,"display_name": string,"id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "adult_confirmed_at"?: string | null,"avatar_url"?: string | null,"created_at"?: string,"display_name"?: string,"id": string
                  }
                  Update: {
                    "adult_confirmed_at"?: string | null,"avatar_url"?: string | null,"created_at"?: string,"display_name"?: string,"id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"site_settings": {
                  Row: {
                    "home_layout": string,"id": boolean,"theme": string,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "home_layout"?: string,"id"?: boolean,"theme"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "home_layout"?: string,"id"?: boolean,"theme"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"stage_entrants": {
                  Row: {
                    "entrant": number,"stage_id": string,"team_id": string,"tournament_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "entrant": number,"stage_id": string,"team_id": string,"tournament_id": string
                  }
                  Update: {
                    "entrant"?: number,"stage_id"?: string,"team_id"?: string,"tournament_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "stage_entrants_stage_id_tournament_id_fkey"
      columns: ["stage_id","tournament_id"]
isOneToOne: false
      referencedRelation: "stages"
      referencedColumns: ["id","tournament_id"]
    },{
      foreignKeyName: "stage_entrants_tournament_id_team_id_fkey"
      columns: ["tournament_id","team_id"]
isOneToOne: false
      referencedRelation: "tournament_teams"
      referencedColumns: ["tournament_id","team_id"]
    }
                  ]
                },"stages": {
                  Row: {
                    "created_at": string,"id": string,"kind": string,"name": string,"playing_conditions": Json | null,"rounds": number,"settings": NonNullable<Json>,"sort_order": number,"tournament_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"kind"?: string,"name": string,"playing_conditions"?: Json | null,"rounds"?: number,"settings"?: NonNullable<Json>,"sort_order"?: number,"tournament_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"kind"?: string,"name"?: string,"playing_conditions"?: Json | null,"rounds"?: number,"settings"?: NonNullable<Json>,"sort_order"?: number,"tournament_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "stages_tournament_id_fkey"
      columns: ["tournament_id"]
isOneToOne: false
      referencedRelation: "tournaments"
      referencedColumns: ["id"]
    }
                  ]
                },"support_fixes": {
                  Row: {
                    "admin_id": string | null,"finished_at": string | null,"fixed_at": string | null,"fixes": number,"id": number,"match_id": string,"reason": string,"started_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "admin_id"?: string | null,"finished_at"?: string | null,"fixed_at"?: string | null,"fixes"?: number,"id"?: never,"match_id": string,"reason": string,"started_at"?: string
                  }
                  Update: {
                    "admin_id"?: string | null,"finished_at"?: string | null,"fixed_at"?: string | null,"fixes"?: number,"id"?: never,"match_id"?: string,"reason"?: string,"started_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "support_fixes_match_id_fkey"
      columns: ["match_id"]
isOneToOne: false
      referencedRelation: "matches"
      referencedColumns: ["id"]
    }
                  ]
                },"support_requests": {
                  Row: {
                    "asked_at": string,"asked_by": string | null,"match_id": string,"note": string,"until": string
                  }
                  ComputedFields: never
                  Insert: {
                    "asked_at"?: string,"asked_by"?: string | null,"match_id": string,"note": string,"until"?: string
                  }
                  Update: {
                    "asked_at"?: string,"asked_by"?: string | null,"match_id"?: string,"note"?: string,"until"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "support_requests_match_id_fkey"
      columns: ["match_id"]
isOneToOne: true
      referencedRelation: "matches"
      referencedColumns: ["id"]
    }
                  ]
                },"sync_refusals": {
                  Row: {
                    "first_at": string,"last_at": string,"match_id": string,"reason": string,"seq": number,"times": number
                  }
                  ComputedFields: never
                  Insert: {
                    "first_at"?: string,"last_at"?: string,"match_id": string,"reason": string,"seq": number,"times"?: number
                  }
                  Update: {
                    "first_at"?: string,"last_at"?: string,"match_id"?: string,"reason"?: string,"seq"?: number,"times"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "sync_refusals_match_id_fkey"
      columns: ["match_id"]
isOneToOne: false
      referencedRelation: "matches"
      referencedColumns: ["id"]
    }
                  ]
                },"team_contacts": {
                  Row: {
                    "name": string | null,"phone": string | null,"team_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "name"?: string | null,"phone"?: string | null,"team_id": string,"updated_at"?: string
                  }
                  Update: {
                    "name"?: string | null,"phone"?: string | null,"team_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "team_contacts_team_id_fkey"
      columns: ["team_id"]
isOneToOne: true
      referencedRelation: "teams"
      referencedColumns: ["id"]
    }
                  ]
                },"team_players": {
                  Row: {
                    "added_at": string,"is_captain": boolean,"left_at": string | null,"player_id": string,"team_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "added_at"?: string,"is_captain"?: boolean,"left_at"?: string | null,"player_id": string,"team_id": string
                  }
                  Update: {
                    "added_at"?: string,"is_captain"?: boolean,"left_at"?: string | null,"player_id"?: string,"team_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "team_players_player_id_fkey"
      columns: ["player_id"]
isOneToOne: false
      referencedRelation: "players"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "team_players_team_id_fkey"
      columns: ["team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["id"]
    }
                  ]
                },"teams": {
                  Row: {
                    "colour": string | null,"created_at": string,"home_ground": string | null,"id": string,"logo_path": string | null,"logo_url": string | null,"name": string,"owner_id": string,"short_name": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "colour"?: string | null,"created_at"?: string,"home_ground"?: string | null,"id"?: string,"logo_path"?: string | null,"logo_url"?: string | null,"name": string,"owner_id"?: string,"short_name"?: string | null
                  }
                  Update: {
                    "colour"?: string | null,"created_at"?: string,"home_ground"?: string | null,"id"?: string,"logo_path"?: string | null,"logo_url"?: string | null,"name"?: string,"owner_id"?: string,"short_name"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"tournament_awards": {
                  Row: {
                    "award": string,"created_at": string,"id": string,"note": string | null,"player_id": string | null,"sort_order": number,"suggested_player_id": string | null,"title": string,"tournament_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "award": string,"created_at"?: string,"id"?: string,"note"?: string | null,"player_id"?: string | null,"sort_order"?: number,"suggested_player_id"?: string | null,"title": string,"tournament_id": string
                  }
                  Update: {
                    "award"?: string,"created_at"?: string,"id"?: string,"note"?: string | null,"player_id"?: string | null,"sort_order"?: number,"suggested_player_id"?: string | null,"title"?: string,"tournament_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "tournament_awards_player_id_fkey"
      columns: ["player_id"]
isOneToOne: false
      referencedRelation: "players"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tournament_awards_suggested_player_id_fkey"
      columns: ["suggested_player_id"]
isOneToOne: false
      referencedRelation: "players"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tournament_awards_tournament_id_fkey"
      columns: ["tournament_id"]
isOneToOne: false
      referencedRelation: "tournaments"
      referencedColumns: ["id"]
    }
                  ]
                },"tournament_players": {
                  Row: {
                    "added_at": string,"player_id": string,"team_id": string,"tournament_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "added_at"?: string,"player_id": string,"team_id": string,"tournament_id": string
                  }
                  Update: {
                    "added_at"?: string,"player_id"?: string,"team_id"?: string,"tournament_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "tournament_players_player_id_fkey"
      columns: ["player_id"]
isOneToOne: false
      referencedRelation: "players"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tournament_players_tournament_id_team_id_fkey"
      columns: ["tournament_id","team_id"]
isOneToOne: false
      referencedRelation: "tournament_teams"
      referencedColumns: ["tournament_id","team_id"]
    }
                  ]
                },"tournament_teams": {
                  Row: {
                    "added_at": string,"group_id": string | null,"team_id": string,"tournament_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "added_at"?: string,"group_id"?: string | null,"team_id": string,"tournament_id": string
                  }
                  Update: {
                    "added_at"?: string,"group_id"?: string | null,"team_id"?: string,"tournament_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "tournament_teams_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "groups"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tournament_teams_team_id_fkey"
      columns: ["team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tournament_teams_tournament_id_fkey"
      columns: ["tournament_id"]
isOneToOne: false
      referencedRelation: "tournaments"
      referencedColumns: ["id"]
    }
                  ]
                },"tournaments": {
                  Row: {
                    "ball_type": string | null,"banner_path": string | null,"champion_team_id": string | null,"created_at": string,"draws": NonNullable<Json>,"ends_on": string | null,"ground": string | null,"id": string,"logo_path": string | null,"name": string,"organizer_name": string | null,"owner_id": string,"playing_conditions": NonNullable<Json>,"prizes": string | null,"rules": NonNullable<Json>,"rules_notes": string | null,"slug": string,"squads_final_at": string | null,"starts_on": string | null,"status": string,"visibility": string
                  }
                  ComputedFields: never
                  Insert: {
                    "ball_type"?: string | null,"banner_path"?: string | null,"champion_team_id"?: string | null,"created_at"?: string,"draws"?: NonNullable<Json>,"ends_on"?: string | null,"ground"?: string | null,"id"?: string,"logo_path"?: string | null,"name": string,"organizer_name"?: string | null,"owner_id"?: string,"playing_conditions": NonNullable<Json>,"prizes"?: string | null,"rules": NonNullable<Json>,"rules_notes"?: string | null,"slug": string,"squads_final_at"?: string | null,"starts_on"?: string | null,"status"?: string,"visibility"?: string
                  }
                  Update: {
                    "ball_type"?: string | null,"banner_path"?: string | null,"champion_team_id"?: string | null,"created_at"?: string,"draws"?: NonNullable<Json>,"ends_on"?: string | null,"ground"?: string | null,"id"?: string,"logo_path"?: string | null,"name"?: string,"organizer_name"?: string | null,"owner_id"?: string,"playing_conditions"?: NonNullable<Json>,"prizes"?: string | null,"rules"?: NonNullable<Json>,"rules_notes"?: string | null,"slug"?: string,"squads_final_at"?: string | null,"starts_on"?: string | null,"status"?: string,"visibility"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "tournaments_champion_team_id_fkey"
      columns: ["champion_team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "accept_owner_invite":
{ Args: { "p_adult": boolean,"p_token": string }; Returns: string
                           },
"accept_scorer_invite":
{ Args: { "p_adult": boolean,"p_token": string }; Returns: string
                           },
"accept_squad_invite":
{ Args: { "p_adult": boolean,"p_name"?: string,"p_player_id"?: string,"p_role"?: string,"p_token": string }; Returns: string
                           },
"accept_tournament_owner_invite":
{ Args: { "p_adult": boolean,"p_token": string }; Returns: string
                           },
"account_clash":
{ Args: { "p_player_id": string,"p_profile_id": string }; Returns: string
                           },
"account_deletion_preview":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"add_fixtures":
{ Args: { "p_fixtures": Json,"p_stage_id": string }; Returns: number
                           },
"add_knockout_matches":
{ Args: { "p_matches": Json,"p_stage_id": string }; Returns: number
                           },
"admin_finish_fix":
{ Args: { "p_match_id": string }; Returns: undefined
                           },
"admin_free_lock":
{ Args: { "p_match_id": string }; Returns: boolean
                           },
"admin_health":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"admin_hidden_pages":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"admin_hide_page":
{ Args: { "p_id": string,"p_kind": string,"p_reason": string }; Returns: undefined
                           },
"admin_highlights":
{ Args: { "p_this_month": boolean }; Returns: Json
                           },
"admin_list_matches":
{ Args: { "p_page"?: number,"p_problem"?: string,"p_search"?: string,"p_status"?: string }; Returns: Json
                           },
"admin_list_tournaments":
{ Args: { "p_page"?: number,"p_search"?: string,"p_status"?: string }; Returns: Json
                           },
"admin_match":
{ Args: { "p_match_id": string }; Returns: Json
                           },
"admin_move_player":
{ Args: { "p_admin_id": string,"p_device_id": string,"p_in": string,"p_match_id": string,"p_next_seq": number,"p_out": string,"p_result"?: Json,"p_state": Json }; Returns: undefined
                           },
"admin_overview":
{ Args: { "p_days"?: number }; Returns: Json
                           },
"admin_page":
{ Args: { "p_key": string,"p_kind": string }; Returns: Json
                           },
"admin_rebuild_score":
{ Args: { "p_admin_id": string,"p_last_seq": number,"p_match_id": string,"p_result"?: Json,"p_state": Json }; Returns: undefined
                           },
"admin_set_site_settings":
{ Args: { "p_home_layout": string,"p_theme": string }; Returns: undefined
                           },
"admin_show_page":
{ Args: { "p_id": string,"p_kind": string }; Returns: undefined
                           },
"admin_start_fix":
{ Args: { "p_match_id": string,"p_reason": string }; Returns: undefined
                           },
"ask_for_help":
{ Args: { "p_match_id": string,"p_note": string }; Returns: string
                           },
"blog_stat":
{ Args: { "p_block": Json }; Returns: Json
                           },
"can_read_match":
{ Args: { "p_match_id": string }; Returns: boolean
                           },
"can_read_tournament":
{ Args: { "p_tournament_id": string }; Returns: boolean
                           },
"change_toss":
{ Args: { "p_device_id": string,"p_match_id": string,"p_toss": Json }; Returns: undefined
                           },
"clear_erased_sign_ins":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"close_help":
{ Args: { "p_match_id": string }; Returns: undefined
                           },
"count_support_fix":
{ Args: { "p_match_id": string,"p_user_id": string }; Returns: undefined
                           },
"create_match":
{ Args: { "p_away_team_id": string,"p_away_xi": Json,"p_ground"?: string,"p_home_team_id": string,"p_home_xi": Json,"p_playing_conditions": Json,"p_toss": Json,"p_visibility"?: string }; Returns: string
                           },
"create_owner_invite":
{ Args: { "p_team_id": string }; Returns: {
              "expires_at": string,"token": string
            }[]
                           },
"create_scorer_invite":
{ Args: { "p_match_id": string }; Returns: {
              "expires_at": string,"token": string
            }[]
                           },
"create_squad_invite":
{ Args: { "p_days"?: number,"p_team_id": string }; Returns: {
              "expires_at": string,"token": string
            }[]
                           },
"create_tournament":
{ Args: { "p_ends_on"?: string,"p_ground"?: string,"p_name": string,"p_playing_conditions": Json,"p_rounds"?: number,"p_rules": Json,"p_slug": string,"p_stages"?: Json,"p_starts_on"?: string,"p_visibility"?: string }; Returns: string
                           },
"create_tournament_owner_invite":
{ Args: { "p_include_teams"?: boolean,"p_tournament_id": string }; Returns: {
              "expires_at": string,"token": string
            }[]
                           },
"edits_tournament_squad":
{ Args: { "p_team_id": string,"p_tournament_id": string }; Returns: boolean
                           },
"erase_account":
{ Args: { "p_keep_name": boolean,"p_user_id": string }; Returns: undefined
                           },
"goes_with_account":
{ Args: { "p_user_id": string }; Returns: {
              "id": string,"kind": string
            }[]
                           },
"help_is_open":
{ Args: { "p_match_id": string }; Returns: boolean
                           },
"in_tournament_squad":
{ Args: { "p_player_id": string,"p_tournament_id": string }; Returns: boolean
                           },
"invite_hash":
{ Args: { "p_token": string }; Returns: string
                           },
"invite_preview":
{ Args: { "p_token": string }; Returns: Json
                           },
"invite_teams":
{ Args: { "p_invite_id": string }; Returns: string[]
                           },
"is_platform_admin":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"is_team_manager":
{ Args: { "p_team_id": string }; Returns: boolean
                           },
"list_matches":
{ Args: { "p_after_at"?: string,"p_after_id"?: string,"p_limit"?: number,"p_oldest_first"?: boolean,"p_overs"?: number,"p_scope"?: string,"p_search"?: string,"p_status"?: string }; Returns: {
              "away": Json,"balls_per_over": number,"home": Json,"id": string,"innings": Json,"overs": number,"played_at": string,"result": Json,"status": string,"tournament_id": string,"tournament_name": string,"tournament_slug": string
            }[]
                           },
"list_tournaments":
{ Args: { "p_after_at"?: string,"p_after_id"?: string,"p_by_start"?: boolean,"p_limit"?: number,"p_scope"?: string,"p_search"?: string,"p_status"?: string }; Returns: {
              "ends_on": string,"ground": string,"id": string,"logo_path": string,"name": string,"organizer_name": string,"slug": string,"sort_at": string,"starts_on": string,"status": string,"team_count": number
            }[]
                           },
"manages_player":
{ Args: { "p_player_id": string }; Returns: boolean
                           },
"match_to_fix":
{ Args: { "p_device_id": string,"p_match_id": string }; Returns: {
              "assigned_scorer_id": string | null,
"away_team_id": string,
"bracket_key": string | null,
"conditions_version": number,
"created_at": string,
"created_by": string,
"ground": string | null,
"group_id": string | null,
"home_team_id": string,
"id": string,
"match_number": number | null,
"playing_conditions": NonNullable<Json>,
"round": number | null,
"scheduled_at": string | null,
"scorer_device_id": string | null,
"scorer_id": string | null,
"scorer_lock_expires_at": string | null,
"stage_id": string | null,
"status": string,
"toss": Json | null,
"tournament_id": string | null,
"visibility": string
            }
                          SetofOptions: {
        from: "*"
        to: "matches"
        isOneToOne: true
        isSetofReturn: false
      } },
"orphan_images":
{ Args: Record<PropertyKey, never>; Returns: string[]
                           },
"owns_image":
{ Args: { "p_name": string }; Returns: boolean
                           },
"owns_tournament":
{ Args: { "p_tournament_id": string }; Returns: boolean
                           },
"record_sync_refusal":
{ Args: { "p_match_id": string,"p_reason": string,"p_seq": number }; Returns: undefined
                           },
"release_scorer_lock":
{ Args: { "p_device_id": string,"p_match_id": string }; Returns: boolean
                           },
"remove_scorer":
{ Args: { "p_match_id": string }; Returns: undefined
                           },
"revoke_owner_invite":
{ Args: { "p_team_id": string }; Returns: undefined
                           },
"revoke_squad_invite":
{ Args: { "p_team_id": string }; Returns: undefined
                           },
"revoke_tournament_owner_invite":
{ Args: { "p_tournament_id": string }; Returns: undefined
                           },
"save_entrants":
{ Args: { "p_matches": Json,"p_stage_id": string,"p_teams": (string)[] }; Returns: undefined
                           },
"save_groups":
{ Args: { "p_groups": Json,"p_stage_id": string }; Returns: undefined
                           },
"save_structure":
{ Args: { "p_stages": Json,"p_tournament_id": string }; Returns: undefined
                           },
"set_captain":
{ Args: { "p_player_id"?: string,"p_team_id": string }; Returns: undefined
                           },
"set_past_player":
{ Args: { "p_past": boolean,"p_player_id": string,"p_team_id": string }; Returns: undefined
                           },
"stage_conditions":
{ Args: { "p_stage_id": string }; Returns: Json
                           },
"start_fixture":
{ Args: { "p_away_xi": Json,"p_home_xi": Json,"p_match_id": string,"p_toss": Json }; Returns: undefined
                           },
"stop_help":
{ Args: { "p_match_id": string }; Returns: undefined
                           },
"submit_match_events":
{ Args: { "p_device_id": string,"p_events": Json,"p_match_id": string,"p_next_seq": number,"p_result"?: Json,"p_state": Json,"p_user_id": string }; Returns: number
                           },
"supports_match":
{ Args: { "p_match_id": string,"p_user_id": string }; Returns: boolean
                           },
"swap_player":
{ Args: { "p_device_id": string,"p_in": string,"p_match_id": string,"p_out": string }; Returns: undefined
                           },
"take_scorer_lock":
{ Args: { "p_device_id": string,"p_force"?: boolean,"p_match_id": string }; Returns: Json
                           },
"unlink_player":
{ Args: { "p_player_id": string }; Returns: undefined
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            
          }
        }
} as const
