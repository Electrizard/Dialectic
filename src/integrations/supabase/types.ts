
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "billing_customers": {
                  Row: {
                    "created_at": string,"current_period_end": string | null,"stripe_customer_id": string,"stripe_subscription_id": string | null,"subscription_status": string | null,"synced_at": string | null,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"current_period_end"?: string | null,"stripe_customer_id": string,"stripe_subscription_id"?: string | null,"subscription_status"?: string | null,"synced_at"?: string | null,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"current_period_end"?: string | null,"stripe_customer_id"?: string,"stripe_subscription_id"?: string | null,"subscription_status"?: string | null,"synced_at"?: string | null,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"custom_games": {
                  Row: {
                    "created_at": string,"creator_id": string,"creator_side": string,"debate_id": string | null,"expires_at": string,"id": string,"invite_link": string,"joiner_id": string | null,"status": string,"time_limit": number,"topic": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"creator_id": string,"creator_side": string,"debate_id"?: string | null,"expires_at"?: string,"id"?: string,"invite_link"?: string,"joiner_id"?: string | null,"status"?: string,"time_limit": number,"topic": string
                  }
                  Update: {
                    "created_at"?: string,"creator_id"?: string,"creator_side"?: string,"debate_id"?: string | null,"expires_at"?: string,"id"?: string,"invite_link"?: string,"joiner_id"?: string | null,"status"?: string,"time_limit"?: number,"topic"?: string
                  }
                  Relationships: [
                    
                  ]
                },"debate_messages": {
                  Row: {
                    "created_at": string,"debate_id": string,"id": string,"message": string,"turn_number": number,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"debate_id": string,"id"?: string,"message": string,"turn_number": number,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"debate_id"?: string,"id"?: string,"message"?: string,"turn_number"?: number,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "debate_messages_debate_id_fkey"
      columns: ["debate_id"]
isOneToOne: false
      referencedRelation: "debates"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "debate_messages_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"debate_topics": {
                  Row: {
                    "active": boolean,"category": string,"created_at": string,"id": number,"proposition": string,"question": string,"sort_order": number
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"category": string,"created_at"?: string,"id"?: never,"proposition": string,"question": string,"sort_order": number
                  }
                  Update: {
                    "active"?: boolean,"category"?: string,"created_at"?: string,"id"?: never,"proposition"?: string,"question"?: string,"sort_order"?: number
                  }
                  Relationships: [
                    
                  ]
                },"debates": {
                  Row: {
                    "ai_judgment": string | null,"created_at": string,"current_turn": string | null,"end_requested_by": string | null,"ended_at": string | null,"ended_reason": string | null,"id": string,"judging_attempts": number,"judging_started_at": string | null,"player1_elo_change": number | null,"player1_id": string,"player1_side": string | null,"player1_time_remaining": number,"player2_elo_change": number | null,"player2_id": string,"player2_side": string | null,"player2_time_remaining": number,"result_processed": boolean | null,"source": string,"started_at": string | null,"status": string,"tie_requested_by": string | null,"topic": string,"turn_started_at": string | null,"updated_at": string,"winner_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "ai_judgment"?: string | null,"created_at"?: string,"current_turn"?: string | null,"end_requested_by"?: string | null,"ended_at"?: string | null,"ended_reason"?: string | null,"id"?: string,"judging_attempts"?: number,"judging_started_at"?: string | null,"player1_elo_change"?: number | null,"player1_id": string,"player1_side"?: string | null,"player1_time_remaining"?: number,"player2_elo_change"?: number | null,"player2_id": string,"player2_side"?: string | null,"player2_time_remaining"?: number,"result_processed"?: boolean | null,"source"?: string,"started_at"?: string | null,"status"?: string,"tie_requested_by"?: string | null,"topic": string,"turn_started_at"?: string | null,"updated_at"?: string,"winner_id"?: string | null
                  }
                  Update: {
                    "ai_judgment"?: string | null,"created_at"?: string,"current_turn"?: string | null,"end_requested_by"?: string | null,"ended_at"?: string | null,"ended_reason"?: string | null,"id"?: string,"judging_attempts"?: number,"judging_started_at"?: string | null,"player1_elo_change"?: number | null,"player1_id"?: string,"player1_side"?: string | null,"player1_time_remaining"?: number,"player2_elo_change"?: number | null,"player2_id"?: string,"player2_side"?: string | null,"player2_time_remaining"?: number,"result_processed"?: boolean | null,"source"?: string,"started_at"?: string | null,"status"?: string,"tie_requested_by"?: string | null,"topic"?: string,"turn_started_at"?: string | null,"updated_at"?: string,"winner_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "debates_current_turn_fkey"
      columns: ["current_turn"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "debates_end_requested_by_fkey"
      columns: ["end_requested_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "debates_player1_id_fkey"
      columns: ["player1_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "debates_player2_id_fkey"
      columns: ["player2_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "debates_tie_requested_by_fkey"
      columns: ["tie_requested_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "debates_winner_id_fkey"
      columns: ["winner_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"matchmaking_queue": {
                  Row: {
                    "created_at": string,"elo_rating": number,"id": string,"queue_type": string | null,"side": string | null,"topic": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"elo_rating": number,"id"?: string,"queue_type"?: string | null,"side"?: string | null,"topic"?: string | null,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"elo_rating"?: number,"id"?: string,"queue_type"?: string | null,"side"?: string | null,"topic"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "matchmaking_queue_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["user_id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "created_at": string,"debates_today": number,"elo_rating": number,"id": string,"is_premium": boolean,"last_debate_played_at": string | null,"losses": number,"ties": number,"total_debates": number,"updated_at": string,"user_id": string,"username": string,"wins": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"debates_today"?: number,"elo_rating"?: number,"id"?: string,"is_premium"?: boolean,"last_debate_played_at"?: string | null,"losses"?: number,"ties"?: number,"total_debates"?: number,"updated_at"?: string,"user_id": string,"username": string,"wins"?: number
                  }
                  Update: {
                    "created_at"?: string,"debates_today"?: number,"elo_rating"?: number,"id"?: string,"is_premium"?: boolean,"last_debate_played_at"?: string | null,"losses"?: number,"ties"?: number,"total_debates"?: number,"updated_at"?: string,"user_id"?: string,"username"?: string,"wins"?: number
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "abort_debate":
{ Args: { "p_debate_id": string }; Returns: undefined
                           },
"apply_debate_result":
{ Args: { "p_debate_id": string,"p_judgment": string,"p_rated"?: boolean,"p_winner_id": string }; Returns: boolean
                           },
"apply_stripe_subscription":
{ Args: { "p_current_period_end": string,"p_customer_id": string,"p_status": string,"p_subscription_id": string,"p_synced_at": string }; Returns: string
                           },
"cancel_custom_game":
{ Args: { "p_invite_code": string }; Returns: boolean
                           },
"claim_debate_judging":
{ Args: { "p_debate_id": string }; Returns: Json
                           },
"claim_timeout":
{ Args: { "p_debate_id": string }; Returns: boolean
                           },
"create_custom_game":
{ Args: { "p_side": string,"p_time_limit": number,"p_topic": string }; Returns: string
                           },
"expire_timed_out_debates":
{ Args: Record<PropertyKey, never>; Returns: string[]
                           },
"find_confirmed_user_by_email":
{ Args: { "p_email": string }; Returns: string
                           },
"forfeit_debate":
{ Args: { "p_debate_id": string }; Returns: undefined
                           },
"get_custom_game":
{ Args: { "p_invite_code": string }; Returns: {
              "creator_side": string,"creator_username": string,"expires_at": string,"is_creator": boolean,"time_limit": number,"topic": string
            }[]
                           },
"get_leaderboard":
{ Args: { "p_limit"?: number }; Returns: {
              "elo_rating": number,"games": number,"is_me": boolean,"losses": number,"rank": number,"ties": number,"username": string,"wins": number
            }[]
                           },
"get_my_debate_history":
{ Args: { "p_limit"?: number,"p_offset"?: number }; Returns: {
              "ended_at": string,"ended_reason": string,"has_judgment": boolean,"id": string,"my_elo_change": number,"my_side": string,"opponent_username": string,"result": string,"source": string,"topic": string
            }[]
                           },
"get_my_profile":
{ Args: Record<PropertyKey, never>; Returns: {
              "created_at": string,
"debates_today": number,
"elo_rating": number,
"id": string,
"is_premium": boolean,
"last_debate_played_at": string | null,
"losses": number,
"ties": number,
"total_debates": number,
"updated_at": string,
"user_id": string,
"username": string,
"wins": number
            }
                          SetofOptions: {
        from: "*"
        to: "profiles"
        isOneToOne: true
        isSetofReturn: false
      } },
"get_stripe_customer":
{ Args: { "p_user_id": string }; Returns: string
                           },
"join_custom_game":
{ Args: { "p_invite_code": string }; Returns: string
                           },
"join_queue":
{ Args: { "p_queue_type": string,"p_side"?: string,"p_topic"?: string }; Returns: string
                           },
"leave_queue":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"link_stripe_customer":
{ Args: { "p_customer_id": string,"p_user_id": string }; Returns: string
                           },
"request_end":
{ Args: { "p_debate_id": string }; Returns: undefined
                           },
"respond_end":
{ Args: { "p_accept": boolean,"p_debate_id": string }; Returns: boolean
                           },
"server_now":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"submit_turn":
{ Args: { "p_debate_id": string,"p_message": string }; Returns: Json
                           },
"try_match":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"update_elo_ratings":
{ Args: { "is_tie"?: boolean,"loser_id": string,"winner_id": string }; Returns: undefined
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
  "public": {
          Enums: {
            
          }
        }
} as const
