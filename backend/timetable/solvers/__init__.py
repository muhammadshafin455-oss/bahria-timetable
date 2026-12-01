from . import ga, greedy, sa

SOLVERS = {
    "greedy": greedy.solve,
    "ga": ga.solve,
    "sa": sa.solve,
}
