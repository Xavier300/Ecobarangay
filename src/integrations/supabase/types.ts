export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5";
  };
  public: {
    Tables: {
      cctv_cameras: {
        Row: { id: string; name: string; location: string; created_at: string };
        Insert: { id: string; name: string; location?: string; created_at?: string };
        Update: { id?: string; name?: string; location?: string; created_at?: string };
        Relationships: [];
      };
      cctv_camera_officials: {
        Row: { camera_id: string; user_id: string };
        Insert: { camera_id: string; user_id: string };
        Update: { camera_id?: string; user_id?: string };
        Relationships: [
          {
            foreignKeyName: "cctv_camera_officials_camera_id_fkey";
            columns: ["camera_id"];
            isOneToOne: false;
            referencedRelation: "cctv_cameras";
            referencedColumns: ["id"];
          },
        ];
      };
      ai_garbage_detections: {
        Row: {
          id: string;
          camera_id: string;
          class_name: string;
          confidence: number;
          snapshot_path: string;
          boxes: Json;
          detected_at: string;
          status: string;
          reviewed_by: string | null;
          reviewed_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          camera_id: string;
          class_name?: string;
          confidence: number;
          snapshot_path: string;
          boxes: Json;
          detected_at: string;
          status?: string;
          reviewed_by?: string | null;
          reviewed_at?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          camera_id?: string;
          class_name?: string;
          confidence?: number;
          snapshot_path?: string;
          boxes?: Json;
          detected_at?: string;
          status?: string;
          reviewed_by?: string | null;
          reviewed_at?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "ai_garbage_detections_camera_id_fkey";
            columns: ["camera_id"];
            isOneToOne: false;
            referencedRelation: "cctv_cameras";
            referencedColumns: ["id"];
          },
        ];
      };
      waste_categories: {
        Row: {
          id: string;
          name: string;
          slug: string;
          description: string;
          sort_order: number;
          active: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          slug: string;
          description: string;
          sort_order: number;
          active?: boolean;
          created_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          slug?: string;
          description?: string;
          sort_order?: number;
          active?: boolean;
          created_at?: string;
        };
        Relationships: [];
      };
      waste_subcategories: {
        Row: {
          id: string;
          category_id: string;
          parent_group: string | null;
          name: string;
          description: string;
          active: boolean;
          sort_order: number;
          requires_custom: boolean;
        };
        Insert: {
          id?: string;
          category_id: string;
          parent_group?: string | null;
          name: string;
          description: string;
          active?: boolean;
          sort_order: number;
          requires_custom?: boolean;
        };
        Update: {
          id?: string;
          category_id?: string;
          parent_group?: string | null;
          name?: string;
          description?: string;
          active?: boolean;
          sort_order?: number;
          requires_custom?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: "waste_subcategories_category_id_fkey";
            columns: ["category_id"];
            isOneToOne: false;
            referencedRelation: "waste_categories";
            referencedColumns: ["id"];
          },
        ];
      };
      waste_recording_settings: {
        Row: {
          id: boolean;
          max_weight_kg: number;
        };
        Insert: {
          id?: boolean;
          max_weight_kg?: number;
        };
        Update: {
          id?: boolean;
          max_weight_kg?: number;
        };
        Relationships: [];
      };
      households: {
        Row: {
          id: string;
          user_id: string;
          address: string | null;
          zone: string | null;
          purok: string | null;
          members: number | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          address?: string | null;
          zone?: string | null;
          purok?: string | null;
          members?: number | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          address?: string | null;
          zone?: string | null;
          purok?: string | null;
          members?: number | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      waste_entries: {
        Row: {
          id: string;
          user_id: string;
          household_id: string;
          client_request_id: string;
          measurement_date: string;
          measurement_days: number;
          total_weight: number;
          average_per_day: number;
          notes: string | null;
          photo_path: string | null;
          zone: string | null;
          purok: string | null;
          status: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          household_id: string;
          client_request_id: string;
          measurement_date: string;
          measurement_days?: number;
          total_weight?: number;
          average_per_day?: never;
          notes?: string | null;
          photo_path?: string | null;
          zone?: string | null;
          purok?: string | null;
          status?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          household_id?: string;
          client_request_id?: string;
          measurement_date?: string;
          measurement_days?: number;
          total_weight?: number;
          average_per_day?: never;
          notes?: string | null;
          photo_path?: string | null;
          zone?: string | null;
          purok?: string | null;
          status?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "waste_entries_household_id_user_id_fkey";
            columns: ["household_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "households";
            referencedColumns: ["id", "user_id"];
          },
        ];
      };
      waste_entry_items: {
        Row: {
          id: string;
          waste_entry_id: string;
          category_id: string;
          subcategory_id: string;
          weight_kg: number;
          custom_subcategory: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          waste_entry_id: string;
          category_id: string;
          subcategory_id: string;
          weight_kg: number;
          custom_subcategory?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          waste_entry_id?: string;
          category_id?: string;
          subcategory_id?: string;
          weight_kg?: number;
          custom_subcategory?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "waste_entry_items_waste_entry_id_fkey";
            columns: ["waste_entry_id"];
            isOneToOne: false;
            referencedRelation: "waste_entries";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "waste_entry_items_category_id_fkey";
            columns: ["category_id"];
            isOneToOne: false;
            referencedRelation: "waste_categories";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "waste_entry_items_subcategory_id_category_id_fkey";
            columns: ["subcategory_id", "category_id"];
            isOneToOne: false;
            referencedRelation: "waste_subcategories";
            referencedColumns: ["id", "category_id"];
          },
        ];
      };
      announcements: {
        Row: {
          audience: string;
          body: string | null;
          created_at: string;
          created_by: string | null;
          id: string;
          published_at: string | null;
          scheduled_at: string | null;
          status: string;
          title: string;
          updated_at: string;
          waste_types: string[];
        };
        Insert: {
          audience?: string;
          body?: string | null;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          published_at?: string | null;
          scheduled_at?: string | null;
          status?: string;
          title: string;
          updated_at?: string;
          waste_types?: string[];
        };
        Update: {
          audience?: string;
          body?: string | null;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          published_at?: string | null;
          scheduled_at?: string | null;
          status?: string;
          title?: string;
          updated_at?: string;
          waste_types?: string[];
        };
        Relationships: [];
      };
      collector_zone_assignments: {
        Row: { collector_id: string; zone: string; created_at: string };
        Insert: { collector_id: string; zone: string; created_at?: string };
        Update: { collector_id?: string; zone?: string; created_at?: string };
        Relationships: [];
      };
      compliance_forms: {
        Row: {
          collection_zone: string | null;
          created_at: string;
          household_address: string | null;
          id: string;
          missed_date: string | null;
          remarks: string | null;
          review_comment: string | null;
          resident_id: string | null;
          reviewed_at: string | null;
          reviewed_by: string | null;
          status: string;
          updated_at: string;
          waste_types: string[];
        };
        Insert: {
          collection_zone?: string | null;
          created_at?: string;
          household_address?: string | null;
          id?: string;
          missed_date?: string | null;
          remarks?: string | null;
          review_comment?: string | null;
          resident_id?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          status?: string;
          updated_at?: string;
          waste_types?: string[];
        };
        Update: {
          collection_zone?: string | null;
          created_at?: string;
          household_address?: string | null;
          id?: string;
          missed_date?: string | null;
          remarks?: string | null;
          review_comment?: string | null;
          resident_id?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          status?: string;
          updated_at?: string;
          waste_types?: string[];
        };
        Relationships: [];
      };
      profiles: {
        Row: {
          avatar_url: string | null;
          created_at: string;
          email: string | null;
          full_name: string | null;
          id: string;
          phone: string | null;
          points: number;
          position: string | null;
          status: string;
          tier: string;
          updated_at: string;
          zone: string | null;
        };
        Insert: {
          avatar_url?: string | null;
          created_at?: string;
          email?: string | null;
          full_name?: string | null;
          id: string;
          phone?: string | null;
          points?: number;
          position?: string | null;
          status?: string;
          tier?: string;
          updated_at?: string;
          zone?: string | null;
        };
        Update: {
          avatar_url?: string | null;
          created_at?: string;
          email?: string | null;
          full_name?: string | null;
          id?: string;
          phone?: string | null;
          points?: number;
          position?: string | null;
          status?: string;
          tier?: string;
          updated_at?: string;
          zone?: string | null;
        };
        Relationships: [];
      };
      reports: {
        Row: {
          official_notes: string | null;
          rejection_reason: string | null;
          has_hazardous_history: boolean;
          created_at: string;
          description: string | null;
          id: string;
          latitude: number | null;
          location: string | null;
          longitude: number | null;
          photo_url: string | null;
          reporter_id: string | null;
          reviewed_at: string | null;
          reviewed_by: string | null;
          severity: string;
          status: string;
          title: string | null;
          updated_at: string;
        };
        Insert: {
          official_notes?: string | null;
          rejection_reason?: string | null;
          has_hazardous_history?: boolean;
          created_at?: string;
          description?: string | null;
          id?: string;
          latitude?: number | null;
          location?: string | null;
          longitude?: number | null;
          photo_url?: string | null;
          reporter_id?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          severity?: string;
          status?: string;
          title?: string | null;
          updated_at?: string;
        };
        Update: {
          official_notes?: string | null;
          rejection_reason?: string | null;
          has_hazardous_history?: boolean;
          created_at?: string;
          description?: string | null;
          id?: string;
          latitude?: number | null;
          location?: string | null;
          longitude?: number | null;
          photo_url?: string | null;
          reporter_id?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          severity?: string;
          status?: string;
          title?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      report_status_history: {
        Row: {
          id: string;
          report_id: string | null;
          report_reference: string;
          previous_status: string | null;
          status: string;
          notes: string | null;
          reviewer_id: string | null;
          reviewer_name: string | null;
          changed_at: string;
          hazardous: boolean;
          legacy: boolean;
        };
        Insert: Partial<Database["public"]["Tables"]["report_status_history"]["Row"]> & {
          report_reference: string;
          status: string;
        };
        Update: Partial<Database["public"]["Tables"]["report_status_history"]["Row"]>;
        Relationships: [
          {
            foreignKeyName: "report_status_history_report_id_fkey";
            columns: ["report_id"];
            isOneToOne: false;
            referencedRelation: "reports";
            referencedColumns: ["id"];
          },
        ];
      };
      schedules: {
        Row: {
          collector_id: string | null;
          created_at: string;
          day_of_week: string;
          id: string;
          notes: string | null;
          status: string;
          time_end: string | null;
          time_start: string | null;
          updated_at: string;
          waste_type: string;
          zone: string;
        };
        Insert: {
          collector_id?: string | null;
          created_at?: string;
          day_of_week: string;
          id?: string;
          notes?: string | null;
          status?: string;
          time_end?: string | null;
          time_start?: string | null;
          updated_at?: string;
          waste_type: string;
          zone: string;
        };
        Update: {
          collector_id?: string | null;
          created_at?: string;
          day_of_week?: string;
          id?: string;
          notes?: string | null;
          status?: string;
          time_end?: string | null;
          time_start?: string | null;
          updated_at?: string;
          waste_type?: string;
          zone?: string;
        };
        Relationships: [];
      };
      system_logs: {
        Row: {
          action: string;
          actor_id: string | null;
          category: string;
          created_at: string;
          details: Json | null;
          id: string;
          level: string;
        };
        Insert: {
          action: string;
          actor_id?: string | null;
          category?: string;
          created_at?: string;
          details?: Json | null;
          id?: string;
          level?: string;
        };
        Update: {
          action?: string;
          actor_id?: string | null;
          category?: string;
          created_at?: string;
          details?: Json | null;
          id?: string;
          level?: string;
        };
        Relationships: [];
      };
      user_roles: {
        Row: {
          created_at: string;
          id: string;
          role: Database["public"]["Enums"]["app_role"];
          user_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          role: Database["public"]["Enums"]["app_role"];
          user_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          role?: Database["public"]["Enums"]["app_role"];
          user_id?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      review_report: {
        Args: {
          p_report_id: string;
          p_status: string;
          p_notes: string | null;
          p_expected_updated_at: string;
        };
        Returns: undefined;
      };
      save_household_waste_entry: {
        Args: { p_entry: Json; p_items: Json; p_entry_id?: string | null };
        Returns: string;
      };
      delete_household_waste_entry: {
        Args: { p_entry_id: string };
        Returns: undefined;
      };
      resident_waste_history: {
        Args: {
          p_category_id?: string | null;
          p_date_from?: string | null;
          p_date_to?: string | null;
          p_search?: string | null;
          p_limit?: number;
          p_offset?: number;
        };
        Returns: Json;
      };
      resident_waste_stats: {
        Args: { p_month: string };
        Returns: Json;
      };
      get_household_waste_analytics: {
        Args: {
          p_date_from?: string | null;
          p_date_to?: string | null;
          p_zone?: string | null;
          p_purok?: string | null;
          p_category_id?: string | null;
          p_subcategory_id?: string | null;
          p_granularity?: string;
        };
        Returns: Json;
      };
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"];
          _user_id: string;
        };
        Returns: boolean;
      };
    };
    Enums: {
      app_role: "admin" | "official" | "collector" | "resident";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema["CompositeTypes"] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "official", "collector", "resident"],
    },
  },
} as const;
