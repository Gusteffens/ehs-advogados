import { requireAdmin } from "@/lib/auth";
import {
  getMyAuthorProfile,
  listAllTeamAuthors,
} from "@/app/actions/admin-authors";
import { listAdminUsers } from "@/app/actions/admin-users";
import { AuthorProfileForm } from "@/components/admin/author-profile-form";

export const dynamic = "force-dynamic";

export default async function PerfilPage() {
  const session = await requireAdmin();

  const [authorResult, adminUsersResult, teamAuthorsResult] = await Promise.all([
    getMyAuthorProfile(),
    listAdminUsers(),
    listAllTeamAuthors(),
  ]);

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div>
        <h1 className="font-display text-3xl font-bold text-ink">
          Perfil, Equipe & Segurança
        </h1>
        <p className="text-forest-600 text-sm mt-1">
          Edite sua assinatura editorial, atualize o diretório público da equipe
          (Home, /equipe e Blog) ou gerencie as credenciais de acesso.
        </p>
      </div>

      <AuthorProfileForm
        initialAuthor={authorResult}
        teamMembers={teamAuthorsResult}
        userDefaults={{
          userId: session.userId,
          name: session.name,
          email: session.email,
          imageUrl: session.imageUrl,
        }}
        securityData={{
          users: adminUsersResult.users,
          migrationReady: adminUsersResult.migrationReady,
          error: adminUsersResult.error,
        }}
      />
    </div>
  );
}
