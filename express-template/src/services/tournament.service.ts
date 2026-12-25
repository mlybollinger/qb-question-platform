import prisma from '../lib/prisma';
import { HttpError } from '../lib/httpError';
import { Prisma, TournamentCategory, TournamentRole } from '@prisma/client';
import { getAll as getAllQuestions } from "./question.service";
import { Category, Question } from '@prisma/client';

const memberUserSelect = { id: true, username: true, firstName: true, lastName: true } as const;

export const getAll = () => prisma.tournament.findMany();

/** The sets the user holds a role on, each with that user's roles (`myRoles`). */
export const getAllForUser = async (userId: number) => {
  const tournaments = await prisma.tournament.findMany({
    where: { roles: { some: { userId } } },
    include: { roles: { where: { userId }, select: { roleName: true } } },
    orderBy: { id: 'asc' },
  });
  return tournaments.map(({ roles, ...t }) => ({ ...t, myRoles: roles.map((r) => r.roleName) }));
};

interface CategoryTreeNode extends Category {
  children: CategoryTreeNode[]
}

interface CategoryTree {
  id: string,
  children: CategoryTreeNode[]
}






export const getById = (id: number) => prisma.tournament.findUnique({
    where: { id },
    include: { roles: { include: { user: { select: memberUserSelect } } }, tournamentCategories: true },
});

/**
 * The set's progress: how many questions are at each status, and how many the set needs
 * in all (each category's tossups + bonuses per packet, times the number of packets).
 * `needed` is 0 when the set has no distribution or packet count yet.
 */
export const getQuestionCounts = async (id: number) => {
  const [rows, tournament] = await Promise.all([
    prisma.question.groupBy({ by: ['status'], where: { tournamentId: id }, _count: { _all: true } }),
    prisma.tournament.findUnique({
      where: { id },
      select: { numberOfPackets: true, tournamentCategories: { select: { numTossups: true, numBonuses: true } } },
    }),
  ]);
  const counts = { claimed: 0, written: 0, edited: 0, proofread: 0 };
  for (const row of rows) counts[row.status] = row._count._all;
  const perPacket = (tournament?.tournamentCategories ?? [])
    .reduce((sum, tc) => sum + (tc.numTossups ?? 0) + (tc.numBonuses ?? 0), 0);
  return { counts, needed: perPacket * (tournament?.numberOfPackets ?? 0) };
};




export const create = async (data: {
  name: string;
  metadata?: Prisma.InputJsonValue;
  dueDate?: Date;
  numberOfPackets?: number;
  questionsPerPacket?: number;
  distribution?: Prisma.InputJsonValue;
}, creatorId: number) => {
  // Every top-level group gets a row with no counts, as in the seed, so the group shows
  // in the set's category tree and Set Admin can add its subcategories.
  const groups = await prisma.category.findMany({ where: { parentId: null }, orderBy: { id: 'asc' }, select: { id: true } });
  return prisma.tournament.create({
    data: {
      ...data,
      // The creator becomes an editor, otherwise nobody could open the new set.
      roles: { create: { userId: creatorId, roleName: 'editor' } },
      tournamentCategories: { create: groups.map((g, i) => ({ categoryId: g.id, displayOrder: i })) },
    },
  });
};

export const update = (
  id: number,
  data: Partial<{
    name: string;
    metadata: Prisma.InputJsonValue;
    dueDate: Date | null;
    numberOfPackets: number | null;
    questionsPerPacket: number | null;
    distribution: Prisma.InputJsonValue;
  }>
) => prisma.tournament.update({ where: { id }, data });

export const updateDistribution = (
  tournamentId: number,
  entries: { categoryId: number; numTossups: number; numBonuses: number }[]
) => prisma.$transaction(async (tx) => {
  const last = await tx.tournamentCategory.aggregate({ where: { tournamentId }, _max: { displayOrder: true } });
  let nextOrder = (last._max.displayOrder ?? -1) + 1;
  for (const { categoryId, numTossups, numBonuses } of entries) {
    const { count } = await tx.tournamentCategory.updateMany({
      where: { tournamentId, categoryId },
      data: { numTossups, numBonuses },
    });
    if (count === 0) {
      await tx.tournamentCategory.create({
        data: { tournamentId, categoryId, numTossups, numBonuses, displayOrder: nextOrder++ },
      });
    }
  }
});

export const removeCategory = (tournamentId: number, categoryId: number) =>
  prisma.tournamentCategory.deleteMany({ where: { tournamentId, categoryId } });

export const getAvailableCategories = async (tournamentId: number) => {
  const used = await prisma.tournamentCategory.findMany({ where: { tournamentId }, select: { categoryId: true } });
  return prisma.category.findMany({
    where: {
      parentId: { not: null },
      id: { notIn: used.flatMap((u) => (u.categoryId === null ? [] : [u.categoryId])) },
    },
    orderBy: { name: 'asc' },
  });
};

export const remove = (id: number) => prisma.tournament.delete({ where: { id } });

export const getDistro = (id: number) => {
  return prisma.tournament.findUnique({
    where: { id },
    select: { distribution: true }
  })
}

export const getCategories = async (id: number) => {
  const tournamentCategories = await prisma.tournamentCategory.findMany({
    distinct: ['categoryId'],
    where: {tournamentId: id },
    include: { category: { include: { parent: true } } },
    orderBy: { displayOrder: 'asc' },
  });

  const categories = tournamentCategories.map((entry) => {
    return entry.category;
  });

  return categories;

  }

  


export const assembleQuestionTree = async (id: number): Promise<CategoryTree> => {
  const categories = await prisma.category.findMany({
    where: { 
      tournamentCategories: {
        some: {
          tournamentId: id
        }
      }
    },
    include: {
      // Only this set's distribution row (other sets can use the same category).
      tournamentCategories: { where: { tournamentId: id } },
      questions: {
        where: {
          tournamentId: id
        },
        include: {
          tossup: true,
          claim: true,
          _count: { select: { comments: true } },
          author: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              username: true
            }
          },
          bonus: {
            include: {
              parts: true
            }

          }
        }
      }
    }
  })

  const trees = assembleTreeHelper(categories)
  const myTree = { id: "root", children: trees }
  return myTree;
}


const assembleTreeHelper =  (categories: Category[], parentId: number | null = null): CategoryTreeNode[] => {
  return categories.filter((category) => category.parentId === parentId)
    .map((cat: Category) => ({...cat,  children: assembleTreeHelper(categories, cat.id)}))
}

const assembleQuestionTreeHelper = async (runningTree: any) => {
  const parentIds = Object.keys(runningTree);
  if (!parentIds.length) {
    return [];
  }
  const nodes = await prisma.category.findMany({
    where: {
      id: {
        in: parentIds.map((id) => parseInt(id)),
      }
    },
    include: {
      parent: true
    }
  })

  const newTree = { };
  const terminalNodes = [] 

  for (const node of nodes) {
    if (node.parent?.id && node.parent?.id in newTree) {
        runningTree[node.parent?.id].push(node)
    } else if (!node.parent?.id) {
      terminalNodes.push({ ...node, children: runningTree[node.id] })
    } else {
      runningTree[node.parent?.id] = [node]
    }
  }

  const restOfTree: any = await assembleQuestionTreeHelper(newTree);
  return [...terminalNodes, ...restOfTree];

}
// ── Members ──────────────────────────────────────────────────────────────────


/** Members of a set, one entry per user, with all of their roles. */
export const getMembers = async (tournamentId: number) => {
  const rows = await prisma.tournamentRoleAssignment.findMany({
    where: { tournamentId },
    include: { user: { select: memberUserSelect } },
    orderBy: [{ userId: 'asc' }, { roleName: 'asc' }],
  });
  const byUser = new Map<number, { user: typeof rows[number]['user']; roles: TournamentRole[] }>();
  for (const row of rows) {
    const entry = byUser.get(row.userId) ?? { user: row.user, roles: [] };
    entry.roles.push(row.roleName);
    byUser.set(row.userId, entry);
  }
  return [...byUser.values()].map(({ user, roles }) => ({ ...user, roles }));
};

export const addMember = async (tournamentId: number, username: string, role: TournamentRole) => {
  const user = await prisma.user.findUnique({ where: { username }, select: { id: true } });
  if (!user) throw new HttpError(`No user named "${username}"`, 404);
  await prisma.tournamentRoleAssignment.upsert({
    where: { tournamentId_userId_roleName: { tournamentId, userId: user.id, roleName: role } },
    create: { tournamentId, userId: user.id, roleName: role },
    update: {},
  });
  return getMembers(tournamentId);
};

/** Removes one role, or every role when none is given. A set always keeps at least one editor. */
export const removeMember = async (tournamentId: number, userId: number, role?: TournamentRole) =>
  prisma.$transaction(async (tx) => {
    const { count } = await tx.tournamentRoleAssignment.deleteMany({
      where: { tournamentId, userId, ...(role ? { roleName: role } : {}) },
    });
    if (count === 0) throw new HttpError('That user has no such role on this set', 404);
    if ((await tx.tournamentRoleAssignment.count({ where: { tournamentId, roleName: 'editor' } })) === 0) {
      throw new HttpError("Can't remove the last editor of a set", 400);
    }
    return null;
  }).then(() => getMembers(tournamentId));
