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
    PostgrestVersion: "14.17"
  }
  public: {
    Tables: {
      ai_exploration_state: {
        Row: {
          id: string
          message: string
          status_code: number
          updated_at: string
        }
        Insert: {
          id: string
          message: string
          status_code: number
          updated_at?: string
        }
        Update: {
          id?: string
          message?: string
          status_code?: number
          updated_at?: string
        }
        Relationships: []
      }
      google_maps_settings: {
        Row: {
          browser_key: string
          id: boolean
          server_key: string
        }
        Insert: {
          browser_key?: string
          id?: boolean
          server_key?: string
        }
        Update: {
          browser_key?: string
          id?: boolean
          server_key?: string
        }
        Relationships: []
      }
      payment_orders: {
        Row: {
          access_until: string | null
          amount_paise: number
          created_at: string
          creation_attempt_at: string | null
          currency: string
          id: string
          mode: string
          paid_at: string | null
          razorpay_order_id: string | null
          razorpay_payment_id: string | null
          status: string
          tier: string
          user_id: string
        }
        Insert: {
          access_until?: string | null
          amount_paise: number
          created_at?: string
          creation_attempt_at?: string | null
          currency?: string
          id?: string
          mode: string
          paid_at?: string | null
          razorpay_order_id?: string | null
          razorpay_payment_id?: string | null
          status?: string
          tier: string
          user_id: string
        }
        Update: {
          access_until?: string | null
          amount_paise?: number
          created_at?: string
          creation_attempt_at?: string | null
          currency?: string
          id?: string
          mode?: string
          paid_at?: string | null
          razorpay_order_id?: string | null
          razorpay_payment_id?: string | null
          status?: string
          tier?: string
          user_id?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          created_at: string
          display_name: string | null
          id: string
        }
        Insert: {
          created_at?: string
          display_name?: string | null
          id: string
        }
        Update: {
          created_at?: string
          display_name?: string | null
          id?: string
        }
        Relationships: []
      }
      promotions: {
        Row: {
          active: boolean
          created_at: string
          created_by: string | null
          id: string
          offer: string
          sort_order: number
          sponsor: string
          title: string
          updated_at: string
        }
        Insert: {
          active?: boolean
          created_at?: string
          created_by?: string | null
          id?: string
          offer: string
          sort_order?: number
          sponsor: string
          title: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          created_by?: string | null
          id?: string
          offer?: string
          sort_order?: number
          sponsor?: string
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      subscription_access: {
        Row: {
          first_login_at: string | null
          last_login_at: string | null
          subscription_ends_at: string | null
          trial_ends_at: string
          trial_started_at: string
          trial_started_explicitly: boolean
          user_id: string
        }
        Insert: {
          first_login_at?: string | null
          last_login_at?: string | null
          subscription_ends_at?: string | null
          trial_ends_at: string
          trial_started_at: string
          trial_started_explicitly?: boolean
          user_id: string
        }
        Update: {
          first_login_at?: string | null
          last_login_at?: string | null
          subscription_ends_at?: string | null
          trial_ends_at?: string
          trial_started_at?: string
          trial_started_explicitly?: boolean
          user_id?: string
        }
        Relationships: []
      }
      subscription_settings: {
        Row: {
          currency: string
          id: boolean
          monthly_price: number | null
          paid_mode: boolean
          trial_days: number
          trial_duration_days: number
          updated_at: string
          upi_id: string | null
          upi_payee_name: string | null
          yearly_price: number | null
        }
        Insert: {
          currency?: string
          id?: boolean
          monthly_price?: number | null
          paid_mode?: boolean
          trial_days?: number
          trial_duration_days?: number
          updated_at?: string
          upi_id?: string | null
          upi_payee_name?: string | null
          yearly_price?: number | null
        }
        Update: {
          currency?: string
          id?: boolean
          monthly_price?: number | null
          paid_mode?: boolean
          trial_days?: number
          trial_duration_days?: number
          updated_at?: string
          upi_id?: string | null
          upi_payee_name?: string | null
          yearly_price?: number | null
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      bootstrap_current_user: {
        Args: { _display_name?: string }
        Returns: Database["public"]["Enums"]["app_role"]
      }
      can_use_subscription_app: { Args: never; Returns: boolean }
      complete_payment_order: {
        Args: { _order_id: string; _payment_id: string }
        Returns: {
          access_until: string | null
          amount_paise: number
          created_at: string
          creation_attempt_at: string | null
          currency: string
          id: string
          mode: string
          paid_at: string | null
          razorpay_order_id: string | null
          razorpay_payment_id: string | null
          status: string
          tier: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "payment_orders"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      get_subscription_settings: {
        Args: never
        Returns: {
          currency: string
          id: boolean
          monthly_price: number | null
          paid_mode: boolean
          trial_days: number
          trial_duration_days: number
          updated_at: string
          upi_id: string | null
          upi_payee_name: string | null
          yearly_price: number | null
        }[]
        SetofOptions: {
          from: "*"
          to: "subscription_settings"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      reserve_payment_order: {
        Args: { _mode: string; _tier: string }
        Returns: {
          access_until: string | null
          amount_paise: number
          created_at: string
          creation_attempt_at: string | null
          currency: string
          id: string
          mode: string
          paid_at: string | null
          razorpay_order_id: string | null
          razorpay_payment_id: string | null
          status: string
          tier: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "payment_orders"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      start_subscription_trial: { Args: never; Returns: undefined }
    }
    Enums: {
      app_role: "admin" | "user"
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
    Enums: {
      app_role: ["admin", "user"],
    },
  },
} as const
