"""The same rifle for guards, seen from a distance. See rifle_shape.py for the shape and its sources."""
import os
import sys

sys.path.append(os.path.dirname(__file__))
import rifle_shape

rifle_shape.make("guard-rifle", 0, 256)
