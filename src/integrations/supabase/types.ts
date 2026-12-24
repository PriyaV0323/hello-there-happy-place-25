export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.2"
  }
  public: {
    Tables: {
      balls: {
        Row: {
          ball_no: number
          ball_seq: number
          batter: string
          batting_team: string
          bowler: string
          commentary: string
          created_at: string
          extras: number
          innings: number
          innings_complete: boolean
          is_legal: boolean
          is_wicket: boolean
          kind: string
          match_complete: boolean
          match_id: string
          match_no: number
          non_striker: string
          over_complete: boolean
          over_no: number
          result_text: string | null
          runs_bat: number
          runs_total: number
          score_runs: number
          score_wickets: number
          state: NonNullable<Json>
          target: number | null
          wicket_kind: string | null
          winner: string | null
        }
        ComputedFields: never
        Insert: {
          ball_no: number
          ball_seq: number
          batter: string
          batting_team: string
          bowler: string
          commentary: string
          created_at?: string
          extras?: number
          innings: number
          innings_complete?: boolean
          is_legal?: boolean
          is_wicket?: boolean
          kind: string
          match_complete?: boolean
          match_id: string
          match_no: number
          non_striker: string
          over_complete?: boolean
          over_no: number
          result_text?: string | null
          runs_bat?: number
          runs_total?: number
          score_runs: number
          score_wickets: number
          state: NonNullable<Json>
          target?: number | null
          wicket_kind?: string | null
          winner?: string | null
        }
        Update: {
          ball_no?: number
          ball_seq?: number
          batter?: string
          batting_team?: string
          bowler?: string
          commentary?: string
          created_at?: string
          extras?: number
          innings?: number
          innings_complete?: boolean
          is_legal?: boolean
          is_wicket?: boolean
          kind?: string
          match_complete?: boolean
          match_id?: string
          match_no?: number
          non_striker?: string
          over_complete?: boolean
          over_no?: number
          result_text?: string | null
          runs_bat?: number
          runs_total?: number
          score_runs?: number
          score_wickets?: number
          state?: NonNullable<Json>
          target?: number | null
          wicket_kind?: string | null
          winner?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "balls_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_messages: {
        Row: {
          body: string
          created_at: string
          display_name: string
          flag_reason: string | null
          id: number
          is_flagged: boolean
          match_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          display_name: string
          flag_reason?: string | null
          id?: never
          is_flagged?: boolean
          match_id: string
          user_id: string
        }
        Update: {
          body?: string
          created_at?: string
          display_name?: string
          flag_reason?: string | null
          id?: never
          is_flagged?: boolean
          match_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_messages_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_messages_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["user_id"]
          },
        ]
      }
      matches: {
        Row: {
          ball_interval_seconds: number
          created_at: string
          current_match_no: number
          id: string
          last_ball_seq: number
          overs_per_innings: number
          sim_anchor_at: string
          sim_anchor_seq: number
          status: string
          team_a: string
          team_a_short: string
          team_b: string
          team_b_short: string
          title: string
          updated_at: string
          venue: string
        }
        ComputedFields: never
        Insert: {
          ball_interval_seconds?: number
          created_at?: string
          current_match_no?: number
          id: string
          last_ball_seq?: number
          overs_per_innings?: number
          sim_anchor_at?: string
          sim_anchor_seq?: number
          status?: string
          team_a: string
          team_a_short: string
          team_b: string
          team_b_short: string
          title: string
          updated_at?: string
          venue?: string
        }
        Update: {
          ball_interval_seconds?: number
          created_at?: string
          current_match_no?: number
          id?: string
          last_ball_seq?: number
          overs_per_innings?: number
          sim_anchor_at?: string
          sim_anchor_seq?: number
          status?: string
          team_a?: string
          team_a_short?: string
          team_b?: string
          team_b_short?: string
          title?: string
          updated_at?: string
          venue?: string
        }
        Relationships: []
      }
      predictions: {
        Row: {
          created_at: string
          id: string
          innings: number
          kind: string
          match_id: string
          match_no: number
          over_no: number
          pick: string
          points: number
          resolved_at: string | null
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          innings?: number
          kind: string
          match_id: string
          match_no: number
          over_no?: number
          pick: string
          points?: number
          resolved_at?: string | null
          status?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          innings?: number
          kind?: string
          match_id?: string
          match_no?: number
          over_no?: number
          pick?: string
          points?: number
          resolved_at?: string | null
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "predictions_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "predictions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["user_id"]
          },
        ]
      }
      users: {
        Row: {
          avatar_url: string | null
          created_at: string
          display_name: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          created_at?: string
          display_name?: string
          user_id: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          display_name?: string
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      leaderboard: {
        Args: { p_limit?: number; p_match_id: string }
        Returns: {
          avatar_url: string
          display_name: string
          points: number
          settled: number
          user_id: string
          won: number
        }[]
      }
      resolve_predictions: { Args: { p_match_id: string }; Returns: undefined }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
