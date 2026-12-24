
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
            "account_deletions": {
                  Row: {
                    "attempts": number,"billing_cleared_at": string | null,"completed_at": string | null,"former_username": string | null,"last_error": string | null,"requested_at": string,"requested_by": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempts"?: number,"billing_cleared_at"?: string | null,"completed_at"?: string | null,"former_username"?: string | null,"last_error"?: string | null,"requested_at"?: string,"requested_by"?: string,"user_id": string
                  }
                  Update: {
                    "attempts"?: number,"billing_cleared_at"?: string | null,"completed_at"?: string | null,"former_username"?: string | null,"last_error"?: string | null,"requested_at"?: string,"requested_by"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"account_status": {
                  Row: {
                    "banned_at": string | null,"ineligible_at": string | null,"note": string | null,"suspended_until": string | null,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "banned_at"?: string | null,"ineligible_at"?: string | null,"note"?: string | null,"suspended_until"?: string | null,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "banned_at"?: string | null,"ineligible_at"?: string | null,"note"?: string | null,"suspended_until"?: string | null,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"adjudication_calls": {
                  Row: {
                    "cached_tokens": number | null,"cost_usd": number | null,"created_at": string,"debate_id": string,"effort": string,"error": string | null,"id": number,"input_tokens": number | null,"latency_ms": number,"model": string,"output": Json | null,"output_tokens": number | null,"problems": Json | null,"prompt_version": string,"reasoning_tokens": number | null,"role": string,"valid": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "cached_tokens"?: number | null,"cost_usd"?: number | null,"created_at"?: string,"debate_id": string,"effort": string,"error"?: string | null,"id"?: never,"input_tokens"?: number | null,"latency_ms": number,"model": string,"output"?: Json | null,"output_tokens"?: number | null,"problems"?: Json | null,"prompt_version": string,"reasoning_tokens"?: number | null,"role": string,"valid": boolean
                  }
                  Update: {
                    "cached_tokens"?: number | null,"cost_usd"?: number | null,"created_at"?: string,"debate_id"?: string,"effort"?: string,"error"?: string | null,"id"?: never,"input_tokens"?: number | null,"latency_ms"?: number,"model"?: string,"output"?: Json | null,"output_tokens"?: number | null,"problems"?: Json | null,"prompt_version"?: string,"reasoning_tokens"?: number | null,"role"?: string,"valid"?: boolean
                  }
                  Relationships: [
                    {
      foreignKeyName: "adjudication_calls_debate_id_fkey"
      columns: ["debate_id"]
isOneToOne: false
      referencedRelation: "debates"
      referencedColumns: ["id"]
    }
                  ]
                },"adjudications": {
                  Row: {
                    "continuations": number,"debate_id": string,"escalation_reasons": (string)[],"finished_at": string | null,"last_error": string | null,"margin": number | null,"motion_version": string | null,"policy_version": string | null,"prompt_version": string | null,"route": string | null,"rubric_version": string | null,"schema_version": string | null,"started_at": string,"status": string,"timings": Json | null,"trace": Json | null,"winner": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "continuations"?: number,"debate_id": string,"escalation_reasons"?: (string)[],"finished_at"?: string | null,"last_error"?: string | null,"margin"?: number | null,"motion_version"?: string | null,"policy_version"?: string | null,"prompt_version"?: string | null,"route"?: string | null,"rubric_version"?: string | null,"schema_version"?: string | null,"started_at"?: string,"status"?: string,"timings"?: Json | null,"trace"?: Json | null,"winner"?: string | null
                  }
                  Update: {
                    "continuations"?: number,"debate_id"?: string,"escalation_reasons"?: (string)[],"finished_at"?: string | null,"last_error"?: string | null,"margin"?: number | null,"motion_version"?: string | null,"policy_version"?: string | null,"prompt_version"?: string | null,"route"?: string | null,"rubric_version"?: string | null,"schema_version"?: string | null,"started_at"?: string,"status"?: string,"timings"?: Json | null,"trace"?: Json | null,"winner"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "adjudications_debate_id_fkey"
      columns: ["debate_id"]
isOneToOne: true
      referencedRelation: "debates"
      referencedColumns: ["id"]
    }
                  ]
                },"admin_alerts": {
                  Row: {
                    "claimed_at": string,"kind": string,"ref": string,"sent_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "claimed_at"?: string,"kind": string,"ref": string,"sent_at"?: string | null
                  }
                  Update: {
                    "claimed_at"?: string,"kind"?: string,"ref"?: string,"sent_at"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"age_check_states": {
                  Row: {
                    "state_code": string
                  }
                  ComputedFields: never
                  Insert: {
                    "state_code": string
                  }
                  Update: {
                    "state_code"?: string
                  }
                  Relationships: [
                    
                  ]
                },"age_checks": {
                  Row: {
                    "checked_at": string,"confirmed_adult": boolean | null,"state_code": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "checked_at"?: string,"confirmed_adult"?: boolean | null,"state_code"?: string | null,"user_id": string
                  }
                  Update: {
                    "checked_at"?: string,"confirmed_adult"?: boolean | null,"state_code"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"billing_alerts": {
                  Row: {
                    "created_at": string,"details": string | null,"id": number,"kind": string,"resolved_at": string | null,"stripe_object_id": string | null,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"details"?: string | null,"id"?: never,"kind": string,"resolved_at"?: string | null,"stripe_object_id"?: string | null,"user_id"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"details"?: string | null,"id"?: never,"kind"?: string,"resolved_at"?: string | null,"stripe_object_id"?: string | null,"user_id"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"billing_customers": {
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
                },"blocks": {
                  Row: {
                    "blocked_id": string,"blocker_id": string,"created_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "blocked_id": string,"blocker_id": string,"created_at"?: string
                  }
                  Update: {
                    "blocked_id"?: string,"blocker_id"?: string,"created_at"?: string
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
                    "created_at": string,"debate_id": string,"id": string,"message": string,"redacted_at": string | null,"turn_number": number,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"debate_id": string,"id"?: string,"message": string,"redacted_at"?: string | null,"turn_number": number,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"debate_id"?: string,"id"?: string,"message"?: string,"redacted_at"?: string | null,"turn_number"?: number,"user_id"?: string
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
                    "ai_judgment": string | null,"created_at": string,"current_turn": string | null,"end_requested_by": string | null,"ended_at": string | null,"ended_reason": string | null,"id": string,"judging_attempts": number,"judging_stage": string | null,"judging_started_at": string | null,"player1_elo_change": number | null,"player1_id": string,"player1_side": string | null,"player1_time_remaining": number,"player2_elo_change": number | null,"player2_id": string,"player2_side": string | null,"player2_time_remaining": number,"result_processed": boolean | null,"source": string,"started_at": string | null,"status": string,"tie_requested_by": string | null,"topic": string,"turn_started_at": string | null,"updated_at": string,"winner_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "ai_judgment"?: string | null,"created_at"?: string,"current_turn"?: string | null,"end_requested_by"?: string | null,"ended_at"?: string | null,"ended_reason"?: string | null,"id"?: string,"judging_attempts"?: number,"judging_stage"?: string | null,"judging_started_at"?: string | null,"player1_elo_change"?: number | null,"player1_id": string,"player1_side"?: string | null,"player1_time_remaining"?: number,"player2_elo_change"?: number | null,"player2_id": string,"player2_side"?: string | null,"player2_time_remaining"?: number,"result_processed"?: boolean | null,"source"?: string,"started_at"?: string | null,"status"?: string,"tie_requested_by"?: string | null,"topic": string,"turn_started_at"?: string | null,"updated_at"?: string,"winner_id"?: string | null
                  }
                  Update: {
                    "ai_judgment"?: string | null,"created_at"?: string,"current_turn"?: string | null,"end_requested_by"?: string | null,"ended_at"?: string | null,"ended_reason"?: string | null,"id"?: string,"judging_attempts"?: number,"judging_stage"?: string | null,"judging_started_at"?: string | null,"player1_elo_change"?: number | null,"player1_id"?: string,"player1_side"?: string | null,"player1_time_remaining"?: number,"player2_elo_change"?: number | null,"player2_id"?: string,"player2_side"?: string | null,"player2_time_remaining"?: number,"result_processed"?: boolean | null,"source"?: string,"started_at"?: string | null,"status"?: string,"tie_requested_by"?: string | null,"topic"?: string,"turn_started_at"?: string | null,"updated_at"?: string,"winner_id"?: string | null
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
                },"legal_acceptances": {
                  Row: {
                    "accepted_at": string,"id": number,"privacy_version": string,"source": string,"terms_version": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "accepted_at"?: string,"id"?: never,"privacy_version": string,"source"?: string,"terms_version": string,"user_id": string
                  }
                  Update: {
                    "accepted_at"?: string,"id"?: never,"privacy_version"?: string,"source"?: string,"terms_version"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"legal_documents": {
                  Row: {
                    "effective_at": string,"kind": string,"requires_acceptance": boolean,"version": string
                  }
                  ComputedFields: never
                  Insert: {
                    "effective_at": string,"kind": string,"requires_acceptance"?: boolean,"version": string
                  }
                  Update: {
                    "effective_at"?: string,"kind"?: string,"requires_acceptance"?: boolean,"version"?: string
                  }
                  Relationships: [
                    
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
                    "created_at": string,"debates_today": number,"deleted_at": string | null,"elo_rating": number,"id": string,"is_premium": boolean,"last_debate_played_at": string | null,"losses": number,"ties": number,"total_debates": number,"updated_at": string,"user_id": string,"username": string,"wins": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"debates_today"?: number,"deleted_at"?: string | null,"elo_rating"?: number,"id"?: string,"is_premium"?: boolean,"last_debate_played_at"?: string | null,"losses"?: number,"ties"?: number,"total_debates"?: number,"updated_at"?: string,"user_id": string,"username": string,"wins"?: number
                  }
                  Update: {
                    "created_at"?: string,"debates_today"?: number,"deleted_at"?: string | null,"elo_rating"?: number,"id"?: string,"is_premium"?: boolean,"last_debate_played_at"?: string | null,"losses"?: number,"ties"?: number,"total_debates"?: number,"updated_at"?: string,"user_id"?: string,"username"?: string,"wins"?: number
                  }
                  Relationships: [
                    
                  ]
                },"reports": {
                  Row: {
                    "categories": Json | null,"created_at": string,"debate_id": string | null,"details": string | null,"id": string,"reason": string,"reported_user_id": string | null,"reporter_id": string | null,"resolution": string | null,"resolved_at": string | null,"source": string,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "categories"?: Json | null,"created_at"?: string,"debate_id"?: string | null,"details"?: string | null,"id"?: string,"reason": string,"reported_user_id"?: string | null,"reporter_id"?: string | null,"resolution"?: string | null,"resolved_at"?: string | null,"source"?: string,"status"?: string
                  }
                  Update: {
                    "categories"?: Json | null,"created_at"?: string,"debate_id"?: string | null,"details"?: string | null,"id"?: string,"reason"?: string,"reported_user_id"?: string | null,"reporter_id"?: string | null,"resolution"?: string | null,"resolved_at"?: string | null,"source"?: string,"status"?: string
                  }
                  Relationships: [
                    
                  ]
                },"stripe_events": {
                  Row: {
                    "id": string,"received_at": string,"type": string
                  }
                  ComputedFields: never
                  Insert: {
                    "id": string,"received_at"?: string,"type": string
                  }
                  Update: {
                    "id"?: string,"received_at"?: string,"type"?: string
                  }
                  Relationships: [
                    
                  ]
                },"subscription_consents": {
                  Row: {
                    "checkout_session_id": string | null,"consent_version": string,"created_at": string,"disclosure": string,"id": number,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "checkout_session_id"?: string | null,"consent_version": string,"created_at"?: string,"disclosure": string,"id"?: never,"user_id": string
                  }
                  Update: {
                    "checkout_session_id"?: string | null,"consent_version"?: string,"created_at"?: string,"disclosure"?: string,"id"?: never,"user_id"?: string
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
"accept_legal_documents":
{ Args: { "p_privacy_version": string,"p_terms_version": string }; Returns: boolean
                           },
"admin_export_user":
{ Args: { "p_user_id": string }; Returns: Json
                           },
"admin_judge_report":
{ Args: { "p_days"?: number }; Returns: Json
                           },
"admin_redact_message":
{ Args: { "p_message_id": string,"p_replacement"?: string }; Returns: undefined
                           },
"admin_redact_topic":
{ Args: { "p_debate_id": string,"p_replacement"?: string }; Returns: undefined
                           },
"admin_release_judgment":
{ Args: { "p_debate_id": string }; Returns: undefined
                           },
"admin_replace_in_judgment":
{ Args: { "p_debate_id": string,"p_find": string,"p_replace"?: string }; Returns: number
                           },
"admin_resolve_report":
{ Args: { "p_report_id": string,"p_resolution"?: string,"p_status": string }; Returns: undefined
                           },
"admin_set_ban":
{ Args: { "p_banned": boolean,"p_note"?: string,"p_user_id": string }; Returns: undefined
                           },
"admin_set_ineligible":
{ Args: { "p_ineligible": boolean,"p_note"?: string,"p_user_id": string }; Returns: undefined
                           },
"admin_set_suspension":
{ Args: { "p_note"?: string,"p_until": string,"p_user_id": string }; Returns: undefined
                           },
"admin_set_username":
{ Args: { "p_user_id": string,"p_username": string }; Returns: undefined
                           },
"apply_debate_result":
{ Args: { "p_debate_id": string,"p_judgment": string,"p_rated"?: boolean,"p_winner_id": string }; Returns: boolean
                           },
"apply_stripe_subscription":
{ Args: { "p_current_period_end": string,"p_customer_id": string,"p_status": string,"p_subscription_id": string,"p_synced_at": string }; Returns: string
                           },
"assert_can_purchase":
{ Args: { "p_user_id": string }; Returns: undefined
                           },
"begin_account_deletion":
{ Args: { "p_requested_by"?: string,"p_user_id": string }; Returns: Json
                           },
"billing_account_state":
{ Args: { "p_customer_id": string }; Returns: Json
                           },
"block_player":
{ Args: { "p_user_id": string }; Returns: boolean
                           },
"caller_account_open":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"cancel_custom_game":
{ Args: { "p_invite_code": string }; Returns: boolean
                           },
"claim_alerts":
{ Args: { "p_limit"?: number }; Returns: {
              "info": string,"kind": string,"ref": string,"urgent": boolean
            }[]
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
"finalize_account_deletion":
{ Args: { "p_user_id": string }; Returns: string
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
"get_my_account_state":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"get_my_blocks":
{ Args: Record<PropertyKey, never>; Returns: {
              "blocked_at": string,"user_id": string,"username": string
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
"deleted_at": string | null,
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
"mark_alerts_sent":
{ Args: { "p_kind": string,"p_refs": (string)[] }; Returns: undefined
                           },
"mark_deletion_billing_cleared":
{ Args: { "p_user_id": string }; Returns: undefined
                           },
"record_age_check":
{ Args: { "p_is_adult": boolean,"p_region_token": string }; Returns: Json
                           },
"record_deletion_error":
{ Args: { "p_error": string,"p_user_id": string }; Returns: undefined
                           },
"record_moderation_flag":
{ Args: { "p_categories": Json,"p_debate_id": string,"p_target": string }; Returns: string
                           },
"release_debate_judging":
{ Args: { "p_debate_id": string }; Returns: boolean
                           },
"report_player":
{ Args: { "p_debate_id": string,"p_details"?: string,"p_reason": string }; Returns: string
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
"set_judging_stage":
{ Args: { "p_attempt": number,"p_debate_id": string,"p_stage": string }; Returns: boolean
                           },
"submit_turn":
{ Args: { "p_debate_id": string,"p_message": string }; Returns: Json
                           },
"try_match":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"unblock_player":
{ Args: { "p_user_id": string }; Returns: boolean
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
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            
          }
        }
} as const
